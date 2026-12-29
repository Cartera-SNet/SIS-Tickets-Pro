import { AccesosEsculapioService } from './accesos-esculapio.service';

function armar(
  opciones: { externa?: boolean; servidores?: string[]; empresas?: { servidor: string; cod: string }[] } = {},
) {
  const estado = {
    servidores: [...(opciones.servidores ?? [])],
    empresas: [...(opciones.empresas ?? [])],
  };
  const prisma = {
    usuario: {
      findFirst: async () => ({
        externa: opciones.externa ?? false,
        servidoresAsignados: estado.servidores.map((servidor) => ({ servidor })),
        empresasAsignadas: estado.empresas.map((e) => ({ servidor: e.servidor, empresaCod: e.cod })),
      }),
    },
    catalogoEmpresaEsculapio: {
      findMany: async () => [
        { servidor: 'A', cod: '01', nombre: 'Uno' },
        { servidor: 'B', cod: '01', nombre: 'Uno B' },
        { servidor: 'B', cod: '02', nombre: 'Dos B' },
      ],
    },
    usuarioServidor: {
      findMany: async () => estado.servidores.map((servidor) => ({ servidor })),
      deleteMany: async () => () => (estado.servidores = []),
      createMany:
        async ({ data }: { data: { servidor: string }[] }) =>
        () =>
          (estado.servidores = data.map((fila) => fila.servidor)),
    },
    usuarioEmpresaEsculapio: {
      deleteMany: async () => () => (estado.empresas = []),
      createMany:
        async ({ data }: { data: { servidor: string; empresaCod: string }[] }) =>
        () =>
          (estado.empresas = data.map((fila) => ({ servidor: fila.servidor, cod: fila.empresaCod }))),
    },
    // Las operaciones ya vienen resueltas como funciones que aplican el cambio al estado de prueba.
    $transaction: async (pasos: Promise<() => void>[]) => {
      for (const paso of pasos) (await paso)();
    },
  };
  const esculapio = {
    modo: 'mock',
    obtenerServidores: async () => [
      { $id: '1', Descripcion: 'A', Ip_Conexion: '', Puerto: 1, Usuario: '' },
      { $id: '2', Descripcion: 'B', Ip_Conexion: '', Puerto: 1, Usuario: '' },
    ],
  };
  return { servicio: new AccesosEsculapioService(prisma as never, esculapio as never), estado };
}

describe('asignar servidores y empresas', () => {
  it('guarda servidores y empresas elegidos', async () => {
    const { servicio, estado } = armar();
    await servicio.guardar('u1', { servidores: ['B'], empresas: [{ servidor: 'B', cod: '02' }] }, 'admin');
    expect(estado.servidores).toEqual(['B']);
    expect(estado.empresas).toEqual([{ servidor: 'B', cod: '02' }]);
  });

  it('al quitar un servidor se quitan también sus empresas', async () => {
    const { servicio, estado } = armar({
      servidores: ['A', 'B'],
      empresas: [
        { servidor: 'A', cod: '01' },
        { servidor: 'B', cod: '02' },
      ],
    });
    await servicio.guardar('u1', { servidores: ['B'] }, 'admin');
    expect(estado.empresas).toEqual([{ servidor: 'B', cod: '02' }]);
  });

  it('dejar todo vacío vuelve a «todos»', async () => {
    const { servicio, estado } = armar({ servidores: ['A'], empresas: [{ servidor: 'A', cod: '01' }] });
    await servicio.guardar('u1', { servidores: [], empresas: [] }, 'admin');
    expect(estado.servidores).toEqual([]);
    expect(estado.empresas).toEqual([]);
  });

  it('rechaza empresas sin su servidor, servidores que no existen y empresas fuera de la lista', async () => {
    const { servicio } = armar();
    await expect(servicio.guardar('u1', { empresas: [{ servidor: 'A', cod: '01' }] }, 'admin')).rejects.toMatchObject({
      status: 400,
    });
    await expect(servicio.guardar('u1', { servidores: ['Z'] }, 'admin')).rejects.toMatchObject({ status: 400 });
    await expect(
      servicio.guardar('u1', { servidores: ['A'], empresas: [{ servidor: 'A', cod: '99' }] }, 'admin'),
    ).rejects.toMatchObject({ status: 400 });
  });

  it('las personas de empresas externas no usan servidores', async () => {
    const { servicio } = armar({ externa: true });
    await expect(servicio.guardar('u1', { servidores: ['A'] }, 'admin')).rejects.toMatchObject({ status: 400 });
  });

  it('el catálogo junta los servidores de Esculapio con los ya vistos', async () => {
    const { servicio } = armar({ servidores: ['Viejo'] });
    const catalogo = await servicio.catalogo();
    expect(catalogo.servidores).toEqual(['A', 'B', 'Viejo']);
    expect(catalogo.empresas).toHaveLength(3);
  });
});

describe('lista completa de servidores y empresas', () => {
  function armarCatalogo(
    conUsuario: boolean,
    falla: string[] = [],
    previas: { servidor: string; cod: string; oficial?: boolean }[] = [],
  ) {
    const guardadas: { servidor: string; cod: string; sedeId?: string; oficial?: boolean }[] = [...previas];
    const sedes: { nombre: string; codigoEsculapio: string }[] = [
      { nombre: 'Fundacion Campbell', codigoEsculapio: 'C30' },
    ];
    const llamadas: string[] = [];
    const prisma = {
      catalogoEmpresaEsculapio: {
        upsert: async ({ create }: { create: { servidor: string; cod: string } }) => {
          if (guardadas.some((fila) => fila.servidor === create.servidor && fila.cod === create.cod)) return;
          guardadas.push({ servidor: create.servidor, cod: create.cod });
        },
        update: async ({
          where,
          data,
        }: {
          where: { servidor_cod: { servidor: string; cod: string } };
          data: { sedeId: string };
        }) => {
          const { servidor, cod } = where.servidor_cod;
          Object.assign(guardadas.find((fila) => fila.servidor === servidor && fila.cod === cod)!, data);
        },
        findMany: async () => guardadas.map((fila) => ({ ...fila, nombre: fila.cod })),
      },
      usuarioServidor: { findMany: async () => [] },
      sede: {
        findMany: async () => sedes.map((sede) => ({ id: sede.nombre, esExterna: false, ...sede })),
        create: async ({ data }: { data: { nombre: string; codigoEsculapio: string } }) => {
          sedes.push({ nombre: data.nombre, codigoEsculapio: data.codigoEsculapio });
          return { id: data.nombre, esExterna: false, ...data };
        },
      },
      $transaction: async (pasos: Promise<unknown>[]) => Promise.all(pasos),
    };
    const esculapio = {
      modo: 'mock',
      obtenerServidores: async () => [
        { $id: '1', Descripcion: 'Soledad', Ip_Conexion: 'a', Puerto: 1, Usuario: '' },
        { $id: '2', Descripcion: 'Bahia', Ip_Conexion: 'b', Puerto: 1, Usuario: '' },
      ],
      obtenerEmpresas: async ({
        ipConexion,
        usuario,
        password,
      }: {
        ipConexion: string;
        usuario: string;
        password: string;
      }) => {
        llamadas.push(`${usuario}:${password}@${ipConexion}`);
        if (falla.includes(ipConexion)) throw new Error('sin respuesta');
        return ipConexion === 'a'
          ? [{ cod: 'CCSO', nombre: 'Fundacion Campbell', sede: 'SOLEDAD' }]
          : [
              { cod: 'C30', nombre: 'Fundacion Campbell', sede: 'BAHIA' },
              { cod: 'FMC', nombre: 'Fundacion Mental', sede: 'BAHIA' },
            ];
      },
    };
    const entorno = conUsuario
      ? { esculapioCatalogoUsuario: 'vfranco', esculapioCatalogoClave: 'clave' }
      : { esculapioCatalogoUsuario: null, esculapioCatalogoClave: null };
    const servicio = new AccesosEsculapioService(prisma as never, esculapio as never, entorno as never);
    return { servicio, guardadas, sedes, llamadas };
  }

  it('consulta todos los servidores con el usuario de catálogo y guarda todas las empresas', async () => {
    const { servicio, guardadas, llamadas } = armarCatalogo(true);
    const resultado = await servicio.actualizarCatalogo(true);
    expect(resultado).toEqual({ ok: true, empresas: 3 });
    expect(llamadas.sort()).toEqual(['vfranco:clave@a', 'vfranco:clave@b']);
    // Cada una queda enlazada a su empresa del sistema.
    expect(guardadas).toEqual(
      expect.arrayContaining([
        { servidor: 'Soledad', cod: 'CCSO', sedeId: 'Fundacion Campbell' },
        { servidor: 'Bahia', cod: 'C30', sedeId: 'Fundacion Campbell' },
        { servidor: 'Bahia', cod: 'FMC', sedeId: 'Fundacion Mental' },
      ]),
    );
  });

  it('crea la sede de las empresas nuevas y no repite la que ya existe por nombre o código', async () => {
    const { servicio, sedes } = armarCatalogo(true);
    await servicio.actualizarCatalogo(true);
    expect(sedes.map((sede) => sede.codigoEsculapio).sort()).toEqual(['C30', 'FMC']);
  });

  it('con lista oficial no crea sedes para empresas que no están en ella', async () => {
    const { servicio, sedes } = armarCatalogo(true, [], [{ servidor: 'Soledad', cod: 'CCSO', oficial: true }]);
    await servicio.actualizarCatalogo(true);
    expect(sedes.map((sede) => sede.codigoEsculapio)).toEqual(['C30']);
  });

  it('si un servidor no responde, guarda las empresas de los demás', async () => {
    const { servicio, guardadas } = armarCatalogo(true, ['a']);
    const resultado = await servicio.actualizarCatalogo(true);
    expect(resultado.ok).toBe(true);
    expect(guardadas.map((fila) => fila.servidor)).toEqual(['Bahia', 'Bahia']);
  });

  it('sin usuario de catálogo no consulta nada', async () => {
    const { servicio, llamadas } = armarCatalogo(false);
    expect(await servicio.actualizarCatalogo(true)).toEqual({ ok: false, empresas: 0, motivo: 'sin_usuario' });
    expect(llamadas).toEqual([]);
  });

  it('no repite la consulta antes de 15 minutos', async () => {
    const { servicio, llamadas } = armarCatalogo(true);
    await servicio.actualizarCatalogo(true);
    const antes = llamadas.length;
    expect(await servicio.actualizarCatalogo()).toEqual({ ok: true, empresas: 0, omitido: true });
    expect(llamadas.length).toBe(antes);
  });
});
