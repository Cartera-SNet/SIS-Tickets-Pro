import { AvisosService } from './avisos.service';

function armar() {
  const consultas: { where: Record<string, unknown> }[] = [];
  const prisma = {
    usuario: {
      findMany: async (consulta: { where: Record<string, unknown> }) => {
        consultas.push(consulta);
        return [{ id: 'a1' }];
      },
    },
  };
  const servicio = new AvisosService(prisma as never, {} as never, {} as never);
  return { servicio, consultas };
}

describe('administradores que reciben los avisos', () => {
  it('sin empresa, solo los administradores del grupo', async () => {
    const { servicio, consultas } = armar();
    await servicio.idsAdministradores();
    expect(consultas[0]!.where.OR).toEqual([{ externa: false }]);
  });

  it('con empresa, los del grupo y los administradores de esa empresa', async () => {
    const { servicio, consultas } = armar();
    await servicio.idsAdministradores(['x'], 's1');
    expect(consultas[0]!.where).toMatchObject({ rol: 'ADMINISTRADOR', id: { notIn: ['x'] } });
    expect(consultas[0]!.where.OR).toEqual([{ externa: false }, { externa: true, sedeId: 's1' }]);
  });
});
