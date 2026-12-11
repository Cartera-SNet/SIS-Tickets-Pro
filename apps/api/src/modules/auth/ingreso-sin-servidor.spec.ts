import { UnauthorizedException } from '@nestjs/common';
import { AuthService } from './auth.service';

const SERVIDORES = [
  { $id: '1', Descripcion: 'Servidor de prueba', Ip_Conexion: '10.0.0.1', Puerto: 3306, Usuario: 'c' },
  { $id: '2', Descripcion: 'Campbell', Ip_Conexion: '10.0.0.2', Puerto: 3306, Usuario: 'c' },
];

function armar(opciones: {
  conocidos: string[];
  /** si existe, el usuario ya está registrado como administrador con este servidor guardado */
  admin?: { servidorEsculapio: string | null };
  /** servidor (por IP) → empresas que devuelve; 'caida' simula un servidor que no responde */
  respuestas: Record<string, { cod: string; nombre: string; sede: string }[] | 'caida'>;
}) {
  const llamadas: string[] = [];
  const validaciones: string[] = [];
  const preautenticaciones: unknown[] = [];
  const prisma = {
    intentoAcceso: { findUnique: async () => null, upsert: async () => ({}), deleteMany: async () => ({}) },
    usuario: {
      findMany: async () => opciones.conocidos.map((servidorEsculapio) => ({ servidorEsculapio })),
      findFirst: async () => (opciones.admin ? { id: 'adm', ...opciones.admin } : null),
    },
    preautenticacion: { create: async (datos: unknown) => preautenticaciones.push(datos) },
  };
  const esculapio = {
    modo: 'mock',
    obtenerServidores: async () => SERVIDORES,
    obtenerEmpresas: async (credenciales: { ipConexion: string }) => {
      llamadas.push(credenciales.ipConexion);
      const respuesta = opciones.respuestas[credenciales.ipConexion] ?? [];
      if (respuesta === 'caida') throw new Error('Esculapio respondió 500 en authtoken/tokenjwt');
      return respuesta;
    },
    validarUsuario: async (credenciales: { ipConexion: string }) => {
      validaciones.push(credenciales.ipConexion);
      const respuesta = opciones.respuestas[credenciales.ipConexion] ?? [];
      if (respuesta === 'caida') throw new Error('Esculapio respondió 500 en authtoken/tokenjwt');
      return respuesta.length > 0;
    },
  };
  const servicio = new AuthService(prisma as never, esculapio as never, {} as never, {} as never, {} as never);
  return { servicio, llamadas, validaciones, preautenticaciones };
}

const EMPRESA = { cod: '01', nombre: 'Clínica', sede: 'Norte' };

describe('ingreso de Esculapio sin elegir servidor', () => {
  it('a un usuario conocido solo se le prueba en su servidor', async () => {
    const { servicio, llamadas } = armar({ conocidos: ['Campbell'], respuestas: { '10.0.0.2': [EMPRESA] } });
    const respuesta = await servicio.conectarEsculapio({ usuario: 'victor.yepes', password: 'x', ip: '1.1.1.1' });
    expect(llamadas).toEqual(['10.0.0.2']);
    expect(respuesta.empresas).toEqual([{ ...EMPRESA, servidor: 'Campbell' }]);
  });

  it('un administrador conocido en dos servidores ve las empresas de los dos', async () => {
    const { servicio, llamadas } = armar({
      conocidos: ['Servidor de prueba', 'Campbell'],
      respuestas: { '10.0.0.1': [EMPRESA], '10.0.0.2': [{ cod: '02', nombre: 'Otra', sede: 'Sur' }] },
    });
    const { empresas } = await servicio.conectarEsculapio({ usuario: 'jogaza', password: 'x', ip: '1.1.1.1' });
    expect(llamadas).toHaveLength(2);
    expect(empresas.map((e) => `${e.servidor}:${e.cod}`)).toEqual(['Servidor de prueba:01', 'Campbell:02']);
  });

  it('un usuario nuevo se busca en todos los servidores y queda solo donde la clave sirvió', async () => {
    const { servicio, llamadas } = armar({ conocidos: [], respuestas: { '10.0.0.2': [EMPRESA] } });
    const { empresas } = await servicio.conectarEsculapio({ usuario: 'nuevo', password: 'x', ip: '1.1.1.1' });
    expect(llamadas).toHaveLength(2);
    expect(empresas.map((e) => e.servidor)).toEqual(['Campbell']);
  });

  it('si un servidor está caído pero otro acepta la clave, igual entra', async () => {
    const { servicio } = armar({ conocidos: [], respuestas: { '10.0.0.1': 'caida', '10.0.0.2': [EMPRESA] } });
    const { empresas } = await servicio.conectarEsculapio({ usuario: 'nuevo', password: 'x', ip: '1.1.1.1' });
    expect(empresas).toHaveLength(1);
  });

  it('clave incorrecta en todos: credenciales inválidas; todos caídos: se avisa la causa real, no «clave mala»', async () => {
    const mala = armar({ conocidos: [], respuestas: {} });
    await expect(mala.servicio.conectarEsculapio({ usuario: 'x', password: 'mala', ip: '1.1.1.1' })).rejects.toBeInstanceOf(UnauthorizedException);
    const caidos = armar({ conocidos: [], respuestas: { '10.0.0.1': 'caida', '10.0.0.2': 'caida' } });
    await expect(caidos.servicio.conectarEsculapio({ usuario: 'x', password: 'x', ip: '1.1.1.1' })).rejects.not.toBeInstanceOf(UnauthorizedException);
  });

  it('si la persona sí manda servidor (ingreso antiguo), solo se prueba ese', async () => {
    const { servicio, llamadas } = armar({ conocidos: [], respuestas: { '10.0.0.1': [EMPRESA] } });
    await servicio.conectarEsculapio({ servidor: 'Servidor de prueba', usuario: 'x', password: 'x', ip: '1.1.1.1' });
    expect(llamadas).toEqual(['10.0.0.1']);
  });

  it('esAdministradorEsculapio: solo dice sí si hay un administrador aprobado con ese usuario', async () => {
    const consultas: unknown[] = [];
    const prisma = {
      intentoAcceso: { findUnique: async () => null },
      usuario: { findFirst: async (q: unknown) => { consultas.push(q); return (q as { where: { usuarioEsculapio: { equals: string } } }).where.usuarioEsculapio.equals === 'jogaza' ? { id: '1' } : null; } },
    };
    const servicio = new AuthService(prisma as never, {} as never, {} as never, {} as never, {} as never);
    expect(await servicio.esAdministradorEsculapio(' jogaza ', '1.1.1.1')).toEqual({ administrador: true });
    expect(await servicio.esAdministradorEsculapio('otro', '1.1.1.1')).toEqual({ administrador: false });
    expect(JSON.stringify(consultas[0])).toContain('ADMINISTRADOR');
    expect(JSON.stringify(consultas[0])).toContain('APROBADO');
  });

  describe('administrador entra sin elegir empresa', () => {
    function armarEntrada(admin: { id: string; sedeId: string | null; servidorEsculapio?: string } | null) {
      const sesiones: Record<string, unknown>[] = [];
      const actualizaciones: unknown[] = [];
      let usada = false;
      const previa = { id: 'p1', metodo: 'ESCULAPIO', usado: false, expira: new Date(Date.now() + 60000), usuarioEsculapio: 'jogaza', servidorEsculapio: 'Campbell', empresas: [{ cod: '01', nombre: 'A', sede: 'S', servidor: 'Campbell' }] };
      const prisma = {
        preautenticacion: { findUnique: async () => ({ ...previa, usado: usada }), update: async () => { usada = true; return {}; } },
        usuario: { findFirst: async () => admin, update: async ({ data }: { data: unknown }) => { actualizaciones.push(data); return {}; } },
        sesion: { create: async ({ data }: { data: Record<string, unknown> }) => sesiones.push(data) },
      };
      const servicio = new AuthService(prisma as never, {} as never, {} as never, {} as never, { sessionTtlHours: 8 } as never);
      return { servicio, sesiones, actualizaciones, usada: () => usada };
    }

    it('abre sesión sin empresa y conserva la sede que ya tenía', async () => {
      const { servicio, sesiones, usada } = armarEntrada({ id: 'u1', sedeId: 'sede-1', servidorEsculapio: 'Campbell' });
      await servicio.entrarEsculapio({ token: 'x'.repeat(20), ip: '1.1.1.1', userAgent: 'ua' });
      expect(sesiones).toHaveLength(1);
      expect(sesiones[0]).toMatchObject({ usuarioId: 'u1', empresaCodigo: null, sedeId: 'sede-1' });
      expect(usada()).toBe(true);
    });

    it('guarda el servidor donde sí sirvió la clave cuando era otro', async () => {
      const { servicio, actualizaciones } = armarEntrada({ id: 'u1', sedeId: null, servidorEsculapio: 'Servidor de prueba' });
      await servicio.entrarEsculapio({ token: 'x'.repeat(20), ip: '1.1.1.1', userAgent: 'ua' });
      expect(actualizaciones).toEqual([{ servidorEsculapio: 'Campbell' }]);
    });

    it('si no es administrador se rechaza y la validación sigue sirviendo para elegir empresa', async () => {
      const { servicio, sesiones, usada } = armarEntrada(null);
      await expect(servicio.entrarEsculapio({ token: 'x'.repeat(20), ip: '1.1.1.1', userAgent: 'ua' })).rejects.toBeInstanceOf(UnauthorizedException);
      expect(sesiones).toHaveLength(0);
      expect(usada()).toBe(false);
    });
  });
});

describe('ingreso rápido del administrador', () => {
  it('solo comprueba la clave en su servidor guardado: no pide empresas ni consulta los otros', async () => {
    const { servicio, llamadas, validaciones, preautenticaciones } = armar({
      conocidos: ['Campbell'],
      admin: { servidorEsculapio: 'Campbell' },
      respuestas: { '10.0.0.2': [EMPRESA], '10.0.0.1': [EMPRESA] },
    });
    const respuesta = await servicio.conectarEsculapio({ usuario: 'jogaza', password: 'x', ip: '1.1.1.1' });
    expect(respuesta).toMatchObject({ administrador: true, empresas: [] });
    expect(validaciones).toEqual(['10.0.0.2']);
    expect(llamadas).toEqual([]);
    expect(preautenticaciones).toHaveLength(1);
  });

  it('si la clave no sirve en el servidor guardado, prueba los demás al mismo tiempo', async () => {
    const { servicio, validaciones, preautenticaciones } = armar({
      conocidos: ['Servidor de prueba'],
      admin: { servidorEsculapio: 'Servidor de prueba' },
      respuestas: { '10.0.0.2': [EMPRESA] },
    });
    await servicio.conectarEsculapio({ usuario: 'jogaza', password: 'x', ip: '1.1.1.1' });
    expect(validaciones.sort()).toEqual(['10.0.0.1', '10.0.0.2']);
    expect((preautenticaciones[0] as { data: { servidorEsculapio: string } }).data.servidorEsculapio).toBe('Campbell');
  });

  it('clave incorrecta en todos: credenciales inválidas', async () => {
    const { servicio } = armar({ conocidos: ['Campbell'], admin: { servidorEsculapio: 'Campbell' }, respuestas: {} });
    await expect(servicio.conectarEsculapio({ usuario: 'jogaza', password: 'mala', ip: '1.1.1.1' })).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('si el servidor guardado está caído pero otro sirve, entra', async () => {
    const { servicio } = armar({
      conocidos: ['Servidor de prueba'],
      admin: { servidorEsculapio: 'Servidor de prueba' },
      respuestas: { '10.0.0.1': 'caida', '10.0.0.2': [EMPRESA] },
    });
    await expect(servicio.conectarEsculapio({ usuario: 'jogaza', password: 'x', ip: '1.1.1.1' })).resolves.toMatchObject({ administrador: true });
  });
});

