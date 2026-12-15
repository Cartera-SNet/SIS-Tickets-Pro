import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { AuthService } from './auth.service';

const SERVIDORES = [
  { $id: '1', Descripcion: 'Servidor de prueba', Ip_Conexion: '10.0.0.1', Puerto: 3306, Usuario: 'c' },
  { $id: '2', Descripcion: 'Campbell', Ip_Conexion: '10.0.0.2', Puerto: 3306, Usuario: 'c' },
];

function armar(opciones: {
  conocidos: string[];
  /** La persona tal como la ve la base: su rol y lo que el administrador le asignó (nada = sin límites). */
  persona?: {
    rol: string;
    servidoresAsignados?: { servidor: string }[];
    empresasAsignadas?: { servidor: string; empresaCod: string }[];
  };
  /** servidor (por IP) → empresas que devuelve; 'caida' simula un servidor que no responde */
  respuestas: Record<string, { cod: string; nombre: string; sede: string }[] | 'caida'>;
}) {
  const llamadas: string[] = [];
  const preautenticaciones: unknown[] = [];
  const catalogo: { create: { servidor: string; cod: string } }[] = [];
  const prisma = {
    $transaction: async (pasos: unknown[]) => Promise.all(pasos),
    catalogoEmpresaEsculapio: {
      upsert: async (datos: { create: { servidor: string; cod: string } }) => {
        catalogo.push(datos);
        return datos;
      },
    },
    intentoAcceso: { findUnique: async () => null, upsert: async () => ({}), deleteMany: async () => ({}) },
    usuario: {
      findMany: async () => opciones.conocidos.map((servidorEsculapio) => ({ servidorEsculapio })),
      findFirst: async () =>
        opciones.persona ? { servidoresAsignados: [], empresasAsignadas: [], ...opciones.persona } : null,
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
  };
  const servicio = new AuthService(prisma as never, esculapio as never, {} as never, {} as never, {} as never);
  return { servicio, llamadas, preautenticaciones, catalogo };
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
    await expect(
      mala.servicio.conectarEsculapio({ usuario: 'x', password: 'mala', ip: '1.1.1.1' }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    const caidos = armar({ conocidos: [], respuestas: { '10.0.0.1': 'caida', '10.0.0.2': 'caida' } });
    await expect(
      caidos.servicio.conectarEsculapio({ usuario: 'x', password: 'x', ip: '1.1.1.1' }),
    ).rejects.not.toBeInstanceOf(UnauthorizedException);
  });

  it('si la persona sí manda servidor (ingreso antiguo), solo se prueba ese', async () => {
    const { servicio, llamadas } = armar({ conocidos: [], respuestas: { '10.0.0.1': [EMPRESA] } });
    await servicio.conectarEsculapio({ servidor: 'Servidor de prueba', usuario: 'x', password: 'x', ip: '1.1.1.1' });
    expect(llamadas).toEqual(['10.0.0.1']);
  });
});

describe('servidores y empresas asignados a la persona', () => {
  const SEGUNDA = { cod: '02', nombre: 'Otra', sede: 'Sur' };
  const RESPUESTAS = { '10.0.0.1': [EMPRESA], '10.0.0.2': [EMPRESA, SEGUNDA] };

  it('sin nada asignado entra a todos los servidores y empresas', async () => {
    const { servicio, llamadas } = armar({ conocidos: [], persona: { rol: 'SOLICITANTE' }, respuestas: RESPUESTAS });
    const { empresas } = await servicio.conectarEsculapio({ usuario: 'ana', password: 'x', ip: '1.1.1.1' });
    expect(llamadas).toHaveLength(2);
    expect(empresas).toHaveLength(3);
  });

  it('con un servidor asignado solo se prueba la clave en ese y solo salen sus empresas', async () => {
    const { servicio, llamadas } = armar({
      conocidos: [],
      persona: { rol: 'TECNICO', servidoresAsignados: [{ servidor: 'Campbell' }] },
      respuestas: RESPUESTAS,
    });
    const { empresas } = await servicio.conectarEsculapio({ usuario: 'ana', password: 'x', ip: '1.1.1.1' });
    expect(llamadas).toEqual(['10.0.0.2']);
    expect(empresas.map((e) => `${e.servidor}:${e.cod}`)).toEqual(['Campbell:01', 'Campbell:02']);
  });

  it('con empresas asignadas salen solo esas', async () => {
    const { servicio } = armar({
      conocidos: [],
      persona: {
        rol: 'SOLICITANTE',
        servidoresAsignados: [{ servidor: 'Campbell' }],
        empresasAsignadas: [{ servidor: 'Campbell', empresaCod: '02' }],
      },
      respuestas: RESPUESTAS,
    });
    const { empresas } = await servicio.conectarEsculapio({ usuario: 'ana', password: 'x', ip: '1.1.1.1' });
    expect(empresas.map((e) => `${e.servidor}:${e.cod}`)).toEqual(['Campbell:02']);
  });

  it('un servidor que no tiene asignado se rechaza con un aviso claro', async () => {
    const { servicio, llamadas } = armar({
      conocidos: [],
      persona: { rol: 'SOLICITANTE', servidoresAsignados: [{ servidor: 'Campbell' }] },
      respuestas: RESPUESTAS,
    });
    await expect(
      servicio.conectarEsculapio({ servidor: 'Servidor de prueba', usuario: 'ana', password: 'x', ip: '1.1.1.1' }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(llamadas).toEqual([]);
  });

  it('los administradores ignoran lo asignado', async () => {
    const { servicio } = armar({
      conocidos: [],
      persona: { rol: 'ADMINISTRADOR', servidoresAsignados: [{ servidor: 'Campbell' }] },
      respuestas: RESPUESTAS,
    });
    const { empresas } = await servicio.conectarEsculapio({ usuario: 'jefe', password: 'x', ip: '1.1.1.1' });
    expect(empresas).toHaveLength(3);
  });

  it('si ninguna empresa suya existe en esos servidores, avisa que no tiene empresas asignadas', async () => {
    const { servicio } = armar({
      conocidos: [],
      persona: {
        rol: 'SOLICITANTE',
        servidoresAsignados: [{ servidor: 'Campbell' }],
        empresasAsignadas: [{ servidor: 'Campbell', empresaCod: '99' }],
      },
      respuestas: RESPUESTAS,
    });
    await expect(servicio.conectarEsculapio({ usuario: 'ana', password: 'x', ip: '1.1.1.1' })).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('guarda en el catálogo todas las empresas que Esculapio devolvió, aunque no se le asignen', async () => {
    const { servicio, catalogo } = armar({
      conocidos: [],
      persona: { rol: 'SOLICITANTE', servidoresAsignados: [{ servidor: 'Campbell' }] },
      respuestas: RESPUESTAS,
    });
    await servicio.conectarEsculapio({ usuario: 'ana', password: 'x', ip: '1.1.1.1' });
    expect(catalogo.map((fila) => `${fila.create.servidor}:${fila.create.cod}`)).toEqual([
      'Campbell:01',
      'Campbell:02',
    ]);
  });

  it('la lista de servidores de la pantalla se acorta cuando ya se escribió el usuario', async () => {
    const { servicio } = armar({
      conocidos: [],
      persona: { rol: 'SOLICITANTE', servidoresAsignados: [{ servidor: 'Campbell' }] },
      respuestas: RESPUESTAS,
    });
    expect((await servicio.servidores('ana')).map((s) => s.descripcion)).toEqual(['Campbell']);
    expect((await servicio.servidores()).map((s) => s.descripcion)).toEqual(['Servidor de prueba', 'Campbell']);
  });
});
