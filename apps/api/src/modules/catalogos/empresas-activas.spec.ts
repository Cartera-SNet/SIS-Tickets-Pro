import { CatalogosService } from './catalogos.service';

function armar(persona: unknown) {
  const consultas: Record<string, unknown>[] = [];
  const prisma = {
    sede: {
      findMany: async (args: { where: Record<string, unknown> }) => {
        consultas.push(args.where);
        return [{ id: 's1', nombre: 'Fundacion Campbell', codigo: null, codigoEsculapio: 'C30' }];
      },
    },
    usuario: { findFirst: async () => persona },
    catalogoEmpresaEsculapio: {
      findMany: async () => [
        { servidor: 'CAMPBELL', cod: 'C30', nombre: 'Fundacion Campbell' },
        { servidor: 'CAMPBELL', cod: 'C31', nombre: 'Clinica Norte' },
      ],
    },
  };
  return { servicio: new CatalogosService(prisma as never), consultas };
}

describe('empresas entre las que se cambia la vista', () => {
  it('el administrador del grupo ve todas', async () => {
    const { servicio, consultas } = armar(null);
    await servicio.empresasActivas({ id: 'a', rol: 'ADMINISTRADOR' });
    expect(consultas[0]).toEqual({ deletedAt: null, activo: true });
  });

  it('el administrador de una empresa externa y el solicitante no tienen lista', async () => {
    const { servicio } = armar(null);
    expect(await servicio.empresasActivas({ id: 'a', rol: 'ADMINISTRADOR', externa: true })).toEqual([]);
    expect(await servicio.empresasActivas({ id: 's', rol: 'SOLICITANTE' })).toEqual([]);
  });

  it('el técnico ve las empresas que tiene asignadas', async () => {
    const { servicio, consultas } = armar({
      servidoresAsignados: [],
      empresasAsignadas: [
        { servidor: 'CAMPBELL', empresaCod: 'C30' },
        { servidor: 'CAMPBELL', empresaCod: 'C31' },
      ],
    });
    await servicio.empresasActivas({ id: 't', rol: 'TECNICO' });
    expect(consultas[0]).toMatchObject({ codigoEsculapio: { in: ['C30', 'C31'] } });
  });

  it('el técnico sin empresas marcadas ve las de sus tickets', async () => {
    const { servicio, consultas } = armar({ servidoresAsignados: [], empresasAsignadas: [] });
    await servicio.empresasActivas({ id: 't', rol: 'TECNICO' });
    expect(consultas[0]).toHaveProperty('tickets');
  });
});
