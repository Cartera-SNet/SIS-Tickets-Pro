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
