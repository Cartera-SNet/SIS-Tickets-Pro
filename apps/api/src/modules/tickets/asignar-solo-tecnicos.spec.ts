import { TicketsService } from './tickets.service';

describe('asignación solo a técnicos', () => {
  it('la lista de «Asignar a» trae únicamente técnicos, nunca administradores', async () => {
    let donde: Record<string, unknown> = {};
    const prisma = {
      ticket: { findMany: async () => [] },
      usuario: {
        findMany: async (args: { where: Record<string, unknown> }) => {
          donde = args.where;
          return [
            {
              id: 't1',
              nombre: 'Luis Pérez',
              sede: { nombre: 'Sede' },
              niveles: [{ nivel: 'N1' }],
              ticketsAsignados: [],
            },
          ];
        },
      },
    };
    const servicio = new TicketsService(prisma as never, {} as never, {} as never, {} as never, {} as never);
    const carga = await servicio.carga({ id: 'a', rol: 'ADMINISTRADOR', sedeId: null, niveles: [] } as never);
    expect(donde).toMatchObject({ rol: 'TECNICO', activo: true, deletedAt: null });
    expect(donde).not.toHaveProperty('OR');
    expect(carga.tecnicos[0]).toEqual({
      id: 't1',
      nombre: 'Luis Pérez',
      sede: 'Sede',
      sedeId: null,
      externa: false,
      rol: 'TECNICO',
      niveles: ['N1'],
      abiertos: 0,
      empresas: [],
    });
  });

  it('asignar busca solo técnicos activos', async () => {
    let donde: Record<string, unknown> = {};
    const prisma = {
      ticket: { findFirst: async () => ({ id: 'x', nivel: 'N1', estado: 'NUEVO', solicitanteId: 's' }) },
      usuario: {
        findFirst: async (args: { where: Record<string, unknown> }) => {
          donde = args.where;
          return null;
        },
      },
    };
    const servicio = new TicketsService(prisma as never, {} as never, {} as never, {} as never, {} as never);
    await expect(
      servicio.asignar({ id: 'a', rol: 'ADMINISTRADOR', sedeId: null, niveles: [] } as never, 'x', 'u'),
    ).rejects.toMatchObject({ status: 400 });
    expect(donde).toMatchObject({ rol: 'TECNICO', activo: true, deletedAt: null });
  });
});
