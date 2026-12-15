import { AuthService } from './auth.service';
import { dominioDeCorreo, esDominioPublico, motivoSinAcceso, normalizarDominio } from './dominios';

type Sede = { id: string; nombre: string; esExterna: boolean; activo: boolean; deletedAt: Date | null };
type Usuario = {
  id: string;
  nombre: string;
  correoGoogle: string | null;
  correoNotificaciones: string | null;
  externa: boolean;
  activo: boolean;
  deletedAt: Date | null;
  sedeId: string | null;
  areaId: string | null;
  rol: string;
  usuarioEsculapio: string | null;
  createdAt: Date;
  estadoAprobacion?: string;
};

const CAMPBELL: Sede = { id: 's-camp', nombre: 'Fundacion Campbell', esExterna: false, activo: true, deletedAt: null };
const FMC: Sede = { id: 's-fmc', nombre: 'Fundacion Medica Campbell', esExterna: false, activo: true, deletedAt: null };
const SALUDNET: Sede = {
  id: 's-net',
  nombre: 'SALUD NET DE COLOMBIA SAS',
  esExterna: true,
  activo: true,
  deletedAt: null,
};

function armar(
  opciones: { dominios?: { dominio: string; sedeId: string | null; activo?: boolean }[]; usuarios?: Usuario[] } = {},
) {
  const sedes = [CAMPBELL, FMC, SALUDNET];
  const areas = [
    { id: 'a-camp', sedeId: 's-camp', activo: true, deletedAt: null },
    { id: 'a-fmc', sedeId: 's-fmc', activo: true, deletedAt: null },
  ];
  const dominios = (
    opciones.dominios ?? [
      { dominio: 'clinicacampbell.com', sedeId: null },
      { dominio: 'salud-net.com', sedeId: 's-net' },
    ]
  ).map((fila) => ({ activo: true, ...fila }));
  const usuarios: Usuario[] = opciones.usuarios ?? [];
  const pre: Record<string, unknown>[] = [];
  const intentos = new Map<string, Record<string, unknown>>();
  const sesiones: unknown[] = [];
  let contador = 0;

  const coincide = (fila: Usuario, where: Record<string, unknown>) => {
    if ('deletedAt' in where && where.deletedAt === null && fila.deletedAt) return false;
    if ('activo' in where && fila.activo !== where.activo) return false;
    if ('externa' in where && fila.externa !== where.externa) return false;
    const o = where.OR as
      { correoGoogle?: { equals: string }; correoNotificaciones?: { equals: string } }[] | undefined;
    if (o) {
      return o.some(
        (c) =>
          (c.correoGoogle && fila.correoGoogle?.toLowerCase() === c.correoGoogle.equals.toLowerCase()) ||
          (c.correoNotificaciones &&
            fila.correoNotificaciones?.toLowerCase() === c.correoNotificaciones.equals.toLowerCase()),
      );
    }
    return true;
  };
  const conSede = (fila: Usuario) => ({ ...fila, sede: sedes.find((s) => s.id === fila.sedeId) ?? null });

  const prisma = {
    dominioPermitido: {
      findFirst: async ({ where }: { where: { dominio: string; activo: boolean } }) => {
        const fila = dominios.find((d) => d.dominio === where.dominio && d.activo);
        if (!fila) return null;
        const sede = sedes.find((s) => s.id === fila.sedeId);
        if (fila.sedeId && (!sede || !sede.activo || sede.deletedAt)) return null;
        return { sedeId: fila.sedeId, sede: sede ? { esExterna: sede.esExterna } : null };
      },
    },
    usuario: {
      findFirst: async ({ where }: { where: Record<string, unknown> }) => {
        const fila = [...usuarios].sort((a, b) => Number(b.activo) - Number(a.activo)).find((u) => coincide(u, where));
        return fila ? conSede(fila) : null;
      },
      create: async ({ data }: { data: Partial<Usuario> }) => {
        contador += 1;
        const fila = {
          id: `nuevo-${contador}`,
          nombre: '',
          correoGoogle: null,
          correoNotificaciones: null,
          externa: false,
          activo: true,
          deletedAt: null,
          sedeId: null,
          areaId: null,
          rol: 'SOLICITANTE',
          usuarioEsculapio: null,
          createdAt: new Date(),
          ...data,
        } as Usuario;
        usuarios.push(fila);
        return fila;
      },
      update: async ({ where, data }: { where: { id: string }; data: Partial<Usuario> }) =>
        Object.assign(
          usuarios.find((u) => u.id === where.id)!,
          data,
        ),
    },
    sede: {
      findFirst: async ({ where }: { where: { id: string; esExterna?: boolean; activo?: boolean } }) =>
        sedes.find(
          (s) =>
            s.id === where.id &&
            !s.deletedAt &&
            (where.activo === undefined || s.activo === where.activo) &&
            (where.esExterna === undefined || s.esExterna === where.esExterna),
        ) ?? null,
    },
    area: {
      findFirst: async ({ where }: { where: { id: string; OR: { sedeId: string | null }[] } }) =>
        areas.find((a) => a.id === where.id && where.OR.some((c) => c.sedeId === a.sedeId)) ?? null,
    },
    tipoPersonal: { findFirst: async () => ({ id: 'tipo1' }) },
    configuracion: { findUnique: async () => null },
    preautenticacion: {
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const fila = { id: `p${pre.length + 1}`, usado: false, correoGoogle: null, nombre: null, ...data };
        pre.push(fila);
        return fila;
      },
      findFirst: async ({ where }: { where: { state: string } }) =>
        pre.find((p) => p.state === where.state && !p.usado && p.correoGoogle === null) ?? null,
      findUnique: async ({ where }: { where: { tokenHash: string } }) =>
        pre.find((p) => p.tokenHash === where.tokenHash) ?? null,
      update: async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) =>
        Object.assign(
          pre.find((p) => p.id === where.id)!,
          data,
        ),
    },
    intentoAcceso: {
      findUnique: async ({ where }: { where: { ip: string } }) => intentos.get(where.ip) ?? null,
      upsert: async ({ where, create }: { where: { ip: string }; create: Record<string, unknown> }) => {
        intentos.set(where.ip, create);
      },
    },
    sesion: {
      create: async ({ data }: { data: unknown }) => {
        sesiones.push(data);
      },
    },
  };
  const google = {
    modo: 'mock' as const,
    urlAutorizacion: () => 'https://google.test',
    intercambiarCodigo: async () => ({ correo: '', nombre: 'Persona Prueba' }),
  };
  const entorno = { googleActivo: true, googleAuthMode: 'mock', sessionTtlHours: 8 };
  const servicio = new AuthService(prisma as never, {} as never, google as never, {} as never, entorno as never);
  const avisos: unknown[] = [];
  servicio.alCrearUsuario = (u) => avisos.push(u);
  return { servicio, usuarios, dominios, pre, sesiones, avisos, ctx: { ip: '1.1.1.1', userAgent: 'test' } };
}

const persona = (extra: Partial<Usuario>): Usuario => ({
  id: 'u1',
  nombre: 'Ana',
  correoGoogle: null,
  correoNotificaciones: null,
  externa: false,
  activo: true,
  deletedAt: null,
  sedeId: 's-camp',
  areaId: 'a-camp',
  rol: 'SOLICITANTE',
  usuarioEsculapio: null,
  createdAt: new Date(),
  ...extra,
});

describe('dominios: funciones puras', () => {
  it('limpia y valida el dominio', () => {
    expect(normalizarDominio(' @Salud-Net.COM ')).toBe('salud-net.com');
    expect(normalizarDominio('clinicacampbell.com.co')).toBe('clinicacampbell.com.co');
    expect(normalizarDominio('sin punto')).toBeNull();
    expect(normalizarDominio('a@b.com')).toBeNull();
    expect(normalizarDominio('')).toBeNull();
  });

  it('reconoce correos públicos y saca el dominio del correo', () => {
    expect(esDominioPublico('gmail.com')).toBe(true);
    expect(esDominioPublico('salud-net.com')).toBe(false);
    expect(dominioDeCorreo('Ana@SALUD-NET.com')).toBe('salud-net.com');
    expect(dominioDeCorreo('mal@@correo.com')).toBe('');
  });

  it('una persona desactivada o de otra clase de empresa no entra', () => {
    const ok = { activo: true, deletedAt: null, externa: false, sedeActiva: true };
    expect(motivoSinAcceso(null, { sedeId: null, externa: false })).toBeNull();
    expect(motivoSinAcceso(ok, { sedeId: null, externa: false })).toBeNull();
    expect(motivoSinAcceso({ ...ok, activo: false }, { sedeId: null, externa: false })).toBe('desactivada');
    expect(motivoSinAcceso({ ...ok, sedeActiva: false }, { sedeId: null, externa: false })).toBe('desactivada');
    expect(motivoSinAcceso(ok, { sedeId: 's', externa: true })).toBe('otraEmpresa');
  });
});

describe('ingreso con Google por dominio', () => {
  it('@gmail.com no entra ni se registra: error claro y nada se crea', async () => {
    const { servicio, usuarios, pre } = armar();
    await expect(servicio.iniciarGoogle('alguien@gmail.com', '1.1.1.1')).rejects.toMatchObject({
      response: { message: 'Este correo no tiene acceso. Usa tu correo de la empresa.' },
    });
    expect(usuarios).toHaveLength(0);
    expect(pre).toHaveLength(0);
  });

  it('una persona ya registrada con un gmail tampoco entra (antes sí podía)', async () => {
    const { servicio } = armar({ usuarios: [persona({ correoGoogle: 'ana@gmail.com' })] });
    await expect(servicio.iniciarGoogle('ana@gmail.com', '1.1.1.1')).rejects.toMatchObject({ status: 403 });
  });

  it('un dominio público no sirve aunque alguien lo haya metido en la tabla', async () => {
    const { servicio } = armar({ dominios: [{ dominio: 'gmail.com', sedeId: null }] });
    await expect(servicio.iniciarGoogle('x@gmail.com', '1.1.1.1')).rejects.toMatchObject({ status: 403 });
  });

  it('un dominio desactivado no deja entrar', async () => {
    const { servicio } = armar({ dominios: [{ dominio: 'clinicacampbell.com', sedeId: null, activo: false }] });
    await expect(servicio.iniciarGoogle('x@clinicacampbell.com', '1.1.1.1')).rejects.toMatchObject({ status: 403 });
  });

  it('un dominio permitido avanza hacia Google, sin importar mayúsculas', async () => {
    const { servicio, pre } = armar();
    const resultado = await servicio.iniciarGoogle(' Ana@ClinicaCampbell.COM ', '1.1.1.1');
    expect(resultado.url).toContain('google');
    expect(pre).toHaveLength(1);
  });

  it('muchos intentos con dominios no permitidos bloquean un rato', async () => {
    const { servicio } = armar();
    for (let i = 0; i < 5; i += 1) {
      await expect(servicio.iniciarGoogle(`x${i}@gmail.com`, '9.9.9.9')).rejects.toMatchObject({ status: 403 });
    }
    await expect(servicio.iniciarGoogle('x@clinicacampbell.com', '9.9.9.9')).rejects.toMatchObject({ status: 429 });
  });

  it('una persona desactivada no entra', async () => {
    const { servicio } = armar({ usuarios: [persona({ correoGoogle: 'ana@clinicacampbell.com', activo: false })] });
    await expect(servicio.iniciarGoogle('ana@clinicacampbell.com', '1.1.1.1')).rejects.toMatchObject({
      response: { message: 'Tu acceso está desactivado. Habla con el administrador.' },
    });
  });

  it('un correo de una persona del grupo no puede usarse en el dominio de una empresa externa', async () => {
    const { servicio } = armar({ usuarios: [persona({ correoNotificaciones: 'ana@salud-net.com' })] });
    await expect(servicio.iniciarGoogle('ana@salud-net.com', '1.1.1.1')).rejects.toMatchObject({
      response: { message: 'Este correo ya está registrado en otra empresa. Habla con el administrador.' },
    });
  });

  it('empresa externa: la persona nueva se crea sola como SOLICITANTE de su empresa', async () => {
    const { servicio, usuarios, sesiones, avisos, ctx } = armar();
    const inicio = await servicio.iniciarGoogle('nueva@salud-net.com', ctx.ip);
    const resultado = await servicio.callbackGoogle(inicio.state, 'codigo', ctx);
    expect(resultado.sesion).not.toBeNull();
    expect(usuarios).toHaveLength(1);
    expect(usuarios[0]).toMatchObject({
      externa: true,
      rol: 'SOLICITANTE',
      sedeId: 's-net',
      correoGoogle: 'nueva@salud-net.com',
      estadoAprobacion: 'PENDIENTE',
    });
    expect(sesiones).toHaveLength(1);
    expect(avisos).toHaveLength(1);
  });

  it('empresa externa: quien ya tiene cuenta con clave entra a la misma cuenta, no se duplica', async () => {
    const cuenta = persona({
      id: 'ext1',
      externa: true,
      sedeId: 's-net',
      areaId: null,
      correoNotificaciones: 'betina@salud-net.com',
    });
    const { servicio, usuarios, ctx } = armar({ usuarios: [cuenta] });
    const inicio = await servicio.iniciarGoogle('betina@salud-net.com', ctx.ip);
    const resultado = await servicio.callbackGoogle(inicio.state, 'codigo', ctx);
    expect(resultado.sesion).not.toBeNull();
    expect(usuarios).toHaveLength(1);
    expect(usuarios[0]!.correoGoogle).toBe('betina@salud-net.com');
    expect(usuarios[0]!.sedeId).toBe('s-net');
  });

  it('empresa del grupo sin empresa fija: la persona elige empresa y área, y queda como SOLICITANTE', async () => {
    const { servicio, usuarios, ctx } = armar();
    const inicio = await servicio.iniciarGoogle('nuevo@clinicacampbell.com', ctx.ip);
    const resultado = await servicio.callbackGoogle(inicio.state, 'codigo', ctx);
    expect(resultado.sesion).toBeNull();
    expect(usuarios).toHaveLength(0);
    await servicio.completarGoogle({ token: resultado.token, sedeId: 's-fmc', areaId: 'a-fmc', ...ctx });
    expect(usuarios[0]).toMatchObject({ rol: 'SOLICITANTE', externa: false, sedeId: 's-fmc', areaId: 'a-fmc' });
  });

  it('no se puede elegir una empresa externa ni un área de otra empresa', async () => {
    const { servicio, usuarios, ctx } = armar();
    const uno = await servicio.callbackGoogle(
      (await servicio.iniciarGoogle('a@clinicacampbell.com', ctx.ip)).state,
      'c',
      ctx,
    );
    await expect(
      servicio.completarGoogle({ token: uno.token, sedeId: 's-net', areaId: 'a-camp', ...ctx }),
    ).rejects.toMatchObject({ status: 400 });
    const dos = await servicio.callbackGoogle(
      (await servicio.iniciarGoogle('b@clinicacampbell.com', ctx.ip)).state,
      'c',
      ctx,
    );
    await expect(
      servicio.completarGoogle({ token: dos.token, sedeId: 's-camp', areaId: 'a-fmc', ...ctx }),
    ).rejects.toMatchObject({ status: 400 });
    expect(usuarios).toHaveLength(0);
  });

  it('si el dominio ya tiene empresa, la persona no puede elegir otra', async () => {
    const { servicio, usuarios, ctx } = armar({ dominios: [{ dominio: 'clinicacampbell.com', sedeId: 's-camp' }] });
    const r = await servicio.callbackGoogle(
      (await servicio.iniciarGoogle('a@clinicacampbell.com', ctx.ip)).state,
      'c',
      ctx,
    );
    await servicio.completarGoogle({ token: r.token, sedeId: 's-fmc', areaId: 'a-camp', ...ctx });
    expect(usuarios[0]!.sedeId).toBe('s-camp');
  });

  it('quien ya tiene empresa y área entra directo y su empresa no cambia', async () => {
    const { servicio, usuarios, ctx } = armar({
      usuarios: [persona({ correoGoogle: 'ana@clinicacampbell.com', sedeId: 's-camp' })],
    });
    const r = await servicio.callbackGoogle(
      (await servicio.iniciarGoogle('ana@clinicacampbell.com', ctx.ip)).state,
      'c',
      ctx,
    );
    expect(r.sesion).not.toBeNull();
    expect(usuarios).toHaveLength(1);
    expect(usuarios[0]!.sedeId).toBe('s-camp');
  });

  it('si quitan el dominio mientras la persona está en Google, no entra', async () => {
    const { servicio, dominios, ctx } = armar();
    const inicio = await servicio.iniciarGoogle('ana@clinicacampbell.com', ctx.ip);
    dominios.length = 0;
    await expect(servicio.callbackGoogle(inicio.state, 'c', ctx)).rejects.toMatchObject({ status: 403 });
  });
});
