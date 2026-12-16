import { HttpException } from '@nestjs/common';
import { hashToken } from '../auth/cripto';
import { AccesoExternoService } from './acceso-externo.service';
import { hashClave } from './clave';
import { ExternasService } from './externas.service';

type Cuenta = {
  id: string;
  nombre: string;
  sedeId: string;
  claveHash: string | null;
  debeCambiarClave: boolean;
  sede: { id: string; nombre: string };
};

async function armar(opciones: { clave?: string | null; temporal?: boolean } = {}) {
  const cuenta: Cuenta = {
    id: 'u1',
    nombre: 'Betina Roman',
    sedeId: 's1',
    claveHash: opciones.clave === null ? null : await hashClave(opciones.clave ?? 'Buena2026x'),
    debeCambiarClave: opciones.temporal ?? false,
    sede: { id: 's1', nombre: 'SALUD NET DE COLOMBIA SAS' },
  };
  const intentos = new Map<string, { intentos: number; primerIntento: Date; bloqueadoHasta: Date | null }>();
  const invitaciones: { id: string; usuarioId: string; tokenHash: string; expira: Date; usadoEn: Date | null }[] = [];
  const busquedas: unknown[] = [];
  const sesiones: string[] = [];
  const avisos: unknown[] = [];
  const historial: { usuarioId: string; tipo: string; fecha: Date }[] = [];
  const prisma = {
    historial: {
      create: async ({ data }: { data: { usuarioId: string; tipo: string } }) => {
        historial.push({ usuarioId: data.usuarioId, tipo: data.tipo, fecha: new Date() });
      },
      findFirst: async ({ where }: { where: { usuarioId: string; tipo: string } }) =>
        [...historial].reverse().find((fila) => fila.usuarioId === where.usuarioId && fila.tipo === where.tipo) ?? null,
    },
    usuario: {
      findFirst: async (consulta: { where: Record<string, unknown> }) => {
        busquedas.push(consulta.where);
        return cuenta;
      },
      update: async ({ data }: { data: Partial<Cuenta> }) => Object.assign(cuenta, data),
    },
    intentoAcceso: {
      findUnique: async ({ where }: { where: { ip: string } }) => {
        const fila = intentos.get(where.ip);
        return fila ? { ip: where.ip, ...fila } : null;
      },
      upsert: async ({
        where,
        create,
      }: {
        where: { ip: string };
        create: { intentos: number; primerIntento: Date; bloqueadoHasta: Date | null };
      }) => {
        intentos.set(where.ip, create);
      },
      deleteMany: async ({ where }: { where: { ip: { in: string[] } } }) => {
        where.ip.in.forEach((llave) => intentos.delete(llave));
      },
    },
    invitacionCuenta: {
      findUnique: async ({ where }: { where: { tokenHash: string } }) => {
        const fila = invitaciones.find((item) => item.tokenHash === where.tokenHash);
        return fila
          ? {
              ...fila,
              usuario: {
                ...cuenta,
                externa: true,
                deletedAt: null,
                activo: true,
                nombres: 'Betina',
                sede: { activo: true, nombre: cuenta.sede.nombre },
              },
            }
          : null;
      },
      updateMany: async ({ where }: { where: { id: string; usadoEn: null } }) => {
        const fila = invitaciones.find((item) => item.id === where.id && item.usadoEn === null);
        if (!fila) return { count: 0 };
        fila.usadoEn = new Date();
        return { count: 1 };
      },
    },
  };
  const auth = {
    abrirSesion: async (usuarioId: string, metodo: string) => {
      sesiones.push(`${usuarioId}:${metodo}`);
      return { token: 't', csrf: 'c' };
    },
    alPedirEnlaceExterno: (info: unknown) => avisos.push(info),
  };
  const servicio = new AccesoExternoService(prisma as never, auth as never);
  const invitar = (token: string, expira = new Date(Date.now() + 3600_000)) =>
    invitaciones.push({
      id: `i${invitaciones.length}`,
      usuarioId: 'u1',
      tokenHash: hashToken(token),
      expira,
      usadoEn: null,
    });
  return { servicio, cuenta, intentos, busquedas, sesiones, avisos, invitar, historial };
}

const IP = '1.1.1.1';

describe('ingreso de empresas externas', () => {
  it('entra con la clave correcta y abre sesión de tipo EXTERNA', async () => {
    const { servicio, sesiones } = await armar();
    const resultado = await servicio.entrar({
      identificador: 'Betina@Salud.com',
      clave: 'Buena2026x',
      ip: IP,
      userAgent: '',
    });
    expect(resultado.debeCambiarClave).toBe(false);
    expect(sesiones).toEqual(['u1:EXTERNA']);
  });

  it('solo busca cuentas externas, activas y de empresas externas activas (nunca las del grupo)', async () => {
    const { servicio, busquedas } = await armar();
    await servicio.entrar({ identificador: 'betina', clave: 'Buena2026x', ip: IP, userAgent: '' });
    expect(busquedas[0]).toMatchObject({
      externa: true,
      deletedAt: null,
      activo: true,
      sede: { esExterna: true, activo: true, deletedAt: null },
    });
  });

  it('clave mala: mismo mensaje, cuenta los intentos y al quinto bloquea', async () => {
    const { servicio, sesiones } = await armar();
    for (let i = 0; i < 4; i += 1) {
      await expect(
        servicio.entrar({ identificador: 'betina', clave: 'mala', ip: IP, userAgent: '' }),
      ).rejects.toMatchObject({ status: 401 });
    }
    await expect(
      servicio.entrar({ identificador: 'betina', clave: 'mala', ip: IP, userAgent: '' }),
    ).rejects.toMatchObject({ status: 401 });
    await expect(
      servicio.entrar({ identificador: 'betina', clave: 'Buena2026x', ip: IP, userAgent: '' }),
    ).rejects.toMatchObject({ status: 429 });
    expect(sesiones).toHaveLength(0);
  });

  it('al quinto fallo deja constancia del bloqueo en el historial', async () => {
    const { servicio, historial } = await armar();
    for (let i = 0; i < 5; i += 1) {
      await expect(
        servicio.entrar({ identificador: 'betina', clave: 'mala', ip: IP, userAgent: '' }),
      ).rejects.toMatchObject({ status: 401 });
    }
    expect(historial.filter((fila) => fila.tipo === 'bloqueo_acceso')).toHaveLength(1);
  });

  it('una cuenta sin clave creada no entra con ninguna', async () => {
    const { servicio } = await armar({ clave: null });
    await expect(
      servicio.entrar({ identificador: 'betina', clave: 'cualquiera1', ip: IP, userAgent: '' }),
    ).rejects.toMatchObject({ status: 401 });
  });

  it('con clave temporal avisa que debe cambiarla', async () => {
    const { servicio } = await armar({ temporal: true });
    const resultado = await servicio.entrar({ identificador: 'betina', clave: 'Buena2026x', ip: IP, userAgent: '' });
    expect(resultado.debeCambiarClave).toBe(true);
  });

  it('una clave temporal vencida ya no sirve', async () => {
    const { servicio, historial, sesiones } = await armar({ temporal: true });
    historial.push({ usuarioId: 'u1', tipo: 'clave_temporal', fecha: new Date(Date.now() - 5 * 86_400_000) });
    await expect(
      servicio.entrar({ identificador: 'betina', clave: 'Buena2026x', ip: IP, userAgent: '' }),
    ).rejects.toMatchObject({ status: 401 });
    expect(sesiones).toHaveLength(0);
  });

  it('una clave temporal recién entregada sí sirve', async () => {
    const { servicio, historial } = await armar({ temporal: true });
    historial.push({ usuarioId: 'u1', tipo: 'clave_temporal', fecha: new Date() });
    const resultado = await servicio.entrar({ identificador: 'betina', clave: 'Buena2026x', ip: IP, userAgent: '' });
    expect(resultado.debeCambiarClave).toBe(true);
  });
});

describe('enlace para crear la clave', () => {
  it('sirve una sola vez y deja entrar', async () => {
    const { servicio, invitar, cuenta, sesiones } = await armar({ clave: null });
    invitar('token-de-prueba-uno');
    const vista = await servicio.mirarInvitacion('token-de-prueba-uno');
    expect(vista).toEqual({ nombre: 'Betina', empresa: 'SALUD NET DE COLOMBIA SAS' });
    await servicio.crearClave({ token: 'token-de-prueba-uno', clave: 'Nueva2026ok', ip: IP, userAgent: '' });
    expect(cuenta.claveHash).toMatch(/^scrypt\$/);
    expect(cuenta.claveHash).not.toContain('Nueva2026ok');
    expect(sesiones).toEqual(['u1:EXTERNA']);
    await expect(
      servicio.crearClave({ token: 'token-de-prueba-uno', clave: 'Otra2026ok', ip: IP, userAgent: '' }),
    ).rejects.toMatchObject({ status: 410 });
  });

  it('vencido o inexistente no sirve', async () => {
    const { servicio, invitar } = await armar({ clave: null });
    invitar('token-vencido-123', new Date(Date.now() - 1000));
    await expect(servicio.mirarInvitacion('token-vencido-123')).rejects.toMatchObject({ status: 410 });
    await expect(servicio.mirarInvitacion('no-existe-123456')).rejects.toMatchObject({ status: 410 });
  });

  it('rechaza una clave floja sin gastar el enlace', async () => {
    const { servicio, invitar, cuenta } = await armar({ clave: null });
    invitar('token-de-prueba-dos');
    await expect(
      servicio.crearClave({ token: 'token-de-prueba-dos', clave: 'corta', ip: IP, userAgent: '' }),
    ).rejects.toMatchObject({ status: 400 });
    expect(cuenta.claveHash).toBeNull();
    await servicio.crearClave({ token: 'token-de-prueba-dos', clave: 'Buena2026ok', ip: IP, userAgent: '' });
  });
});

describe('cambiar clave y «olvidé mi clave»', () => {
  it('pide la clave actual y que la nueva sea distinta', async () => {
    const { servicio, cuenta } = await armar({ temporal: true });
    await expect(servicio.cambiarClave('u1', 'equivocada1', 'Nueva2026ok')).rejects.toBeInstanceOf(HttpException);
    await expect(servicio.cambiarClave('u1', 'Buena2026x', 'Buena2026x')).rejects.toBeInstanceOf(HttpException);
    await servicio.cambiarClave('u1', 'Buena2026x', 'Nueva2026ok');
    expect(cuenta.debeCambiarClave).toBe(false);
  });

  it('responde igual exista o no la cuenta y avisa a los administradores', async () => {
    const { servicio, avisos } = await armar();
    expect(await servicio.olvide('betina', IP)).toEqual({ ok: true });
    expect(avisos).toEqual([{ id: 'u1', nombre: 'Betina Roman', empresa: 'SALUD NET DE COLOMBIA SAS', sedeId: 's1' }]);
  });
});

describe('empresas externas', () => {
  it('guarda el nombre en mayúsculas y no deja repetirlo', async () => {
    const guardadas: Record<string, unknown>[] = [];
    const prisma = {
      sede: {
        findFirst: async ({ where }: { where: { nombre: { equals: string } } }) =>
          guardadas.find((fila) => String(fila.nombre).toLowerCase() === where.nombre.equals.toLowerCase())
            ? { id: 'x' }
            : null,
        create: async ({ data }: { data: Record<string, unknown> }) => {
          guardadas.push(data);
          return { id: 's1', ...data };
        },
      },
    };
    const servicio = new ExternasService(prisma as never);
    const creada = await servicio.crearEmpresa({
      nombre: ' Salud Net de Colombia sas ',
      nit: '900.624.148-4',
      contacto: 'Betina Patricia Roman',
    });
    expect(creada.nombre).toBe('SALUD NET DE COLOMBIA SAS');
    expect(guardadas[0]).toMatchObject({ esExterna: true, nit: '900.624.148-4', contacto: 'Betina Patricia Roman' });
    await expect(servicio.crearEmpresa({ nombre: 'salud net de colombia sas' })).rejects.toMatchObject({ status: 409 });
  });

  it('guarda nombres y apellidos con inicial mayúscula aunque se escriban en mayúsculas', async () => {
    let guardado: Record<string, unknown> = {};
    const prisma = {
      sede: { findFirst: async () => ({ id: 's1' }) },
      tipoPersonal: { findFirst: async () => ({ id: 't1' }) },
      invitacionCuenta: {
        updateMany: async () => ({ count: 0 }),
        create: async () => ({}),
      },
      usuario: {
        findFirst: async () => null,
        create: async ({ data }: { data: Record<string, unknown> }) => {
          guardado = data;
          return { id: 'u9' };
        },
        update: async () => ({}),
      },
      $transaction: async (pasos: unknown[]) => Promise.all(pasos),
    };
    const servicio = new ExternasService(prisma as never);
    await servicio.crearCuenta({
      empresaId: 's1',
      nombres: 'VICTOR',
      apellidos: 'YEPES',
      correo: 'victor@grupo.com',
      modo: 'ENLACE',
    });
    expect(guardado).toMatchObject({ nombres: 'Victor', apellidos: 'Yepes', nombre: 'Victor Yepes', externa: true });
  });

  it('no deja crear una cuenta con el correo o usuario de una persona del grupo', async () => {
    let consulta: { where: { OR: Record<string, unknown>[] } } | null = null;
    const prisma = {
      sede: { findFirst: async () => ({ id: 's1' }) },
      usuario: {
        findFirst: async (c: { where: { OR: Record<string, unknown>[] } }) => {
          consulta = c;
          return { id: 'existente' };
        },
      },
    };
    const servicio = new ExternasService(prisma as never);
    await expect(
      servicio.crearCuenta({
        empresaId: 's1',
        nombres: 'Ana',
        apellidos: 'Pérez',
        correo: 'ana@grupo.com',
        usuario: 'aperez',
        modo: 'ENLACE',
      }),
    ).rejects.toMatchObject({ status: 409 });
    const texto = JSON.stringify(consulta);
    expect(texto).toContain('"externa":false');
    expect(texto).toContain('correoGoogle');
    expect(texto).toContain('usuarioEsculapio');
  });

  it('crea técnicos con los niveles elegidos y solicitantes sin niveles', async () => {
    const guardados: Record<string, unknown>[] = [];
    const prisma = {
      sede: { findFirst: async () => ({ id: 's1' }) },
      tipoPersonal: { findFirst: async () => ({ id: 't1' }) },
      invitacionCuenta: { updateMany: async () => ({ count: 0 }), create: async () => ({}) },
      usuario: {
        findFirst: async () => null,
        create: async ({ data }: { data: Record<string, unknown> }) => {
          guardados.push(data);
          return { id: 'u9' };
        },
        update: async () => ({}),
      },
      $transaction: async (pasos: unknown[]) => Promise.all(pasos),
    };
    const servicio = new ExternasService(prisma as never);
    const base = { empresaId: 's1', nombres: 'Ana', apellidos: 'Pérez', correo: 'ana@x.com', modo: 'ENLACE' as const };
    await servicio.crearCuenta({ ...base, rol: 'TECNICO', niveles: ['N1', 'N2', 'N9'] });
    await servicio.crearCuenta({ ...base, correo: 'b@x.com' });
    expect(guardados[0]).toMatchObject({ rol: 'TECNICO', niveles: { create: [{ nivel: 'N1' }, { nivel: 'N2' }] } });
    expect(guardados[1]).toMatchObject({ rol: 'SOLICITANTE' });
    expect(guardados[1]!.niveles).toBeUndefined();
  });
});
