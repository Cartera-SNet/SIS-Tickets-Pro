import { CatalogosService } from './catalogos.service';

const SEDES = [
  { id: 's1', nombre: 'Fundacion Campbell', codigo: null, codigoEsculapio: 'C30' },
  { id: 's2', nombre: 'Clinica Norte', codigo: null, codigoEsculapio: 'C31' },
];

function armar(persona: unknown) {
  const consultas: Record<string, unknown>[] = [];
  const prisma = {
    sede: {
      findMany: async (args: { where: Record<string, unknown> }) => {
        consultas.push(args.where);
        return SEDES;
      },
    },
    usuario: { findFirst: async () => persona },
    catalogoEmpresaEsculapio: {
      findMany: async () => [
        { servidor: 'CAMPBELL', cod: 'C30', nombre: 'Fundacion Campbell' },
        { servidor: 'CAMPBELL', cod: 'CCSO', nombre: 'Fundacion Campbell' },
        { servidor: 'CAMPBELL', cod: 'C31', nombre: 'Clinica Norte' },
      ],
    },
  };
  return { servicio: new CatalogosService(prisma as never), consultas };
}

describe('empresas entre las que se cambia la vista', () => {
  it('el administrador del grupo ve todas las sedes', async () => {
    const { servicio, consultas } = armar(null);
    const lista = await servicio.empresasActivas({ id: 'a', rol: 'ADMINISTRADOR' });
    expect(consultas[0]).toEqual({ deletedAt: null, activo: true });
    expect(lista).toHaveLength(2);
    expect(lista[0]).toMatchObject({ sedeId: 's1', cod: null });
  });

  it('el administrador de una empresa externa y el solicitante no tienen lista', async () => {
    const { servicio } = armar(null);
    expect(await servicio.empresasActivas({ id: 'a', rol: 'ADMINISTRADOR', externa: true })).toEqual([]);
    expect(await servicio.empresasActivas({ id: 's', rol: 'SOLICITANTE' })).toEqual([]);
  });

  it('el técnico ve cada empresa asignada por separado, aunque caigan en la misma sede', async () => {
    const { servicio } = armar({
      servidoresAsignados: [],
      empresasAsignadas: [
        { servidor: 'CAMPBELL', empresaCod: 'C30' },
        { servidor: 'CAMPBELL', empresaCod: 'CCSO' },
      ],
    });
    const lista = await servicio.empresasActivas({ id: 't', rol: 'TECNICO' });
    expect(lista.map((fila) => [fila.cod, fila.sedeId])).toEqual([
      ['C30', 's1'],
      ['CCSO', 's1'],
    ]);
  });

  it('el técnico sin empresas marcadas ve las de sus tickets', async () => {
    const { servicio, consultas } = armar({ servidoresAsignados: [], empresasAsignadas: [] });
    await servicio.empresasActivas({ id: 't', rol: 'TECNICO' });
    expect(consultas[0]).toHaveProperty('tickets');
  });
});
