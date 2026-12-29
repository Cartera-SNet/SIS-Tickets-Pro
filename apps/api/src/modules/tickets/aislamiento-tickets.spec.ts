import { TicketsService } from './tickets.service';

const MIA = '11111111-1111-4111-8111-111111111111';
const OTRA = '22222222-2222-4222-8222-222222222222';

function montar(prisma: object) {
  return new TicketsService(prisma as never, {} as never, {} as never, {} as never, {} as never);
}

describe('aislamiento de tickets entre empresas', () => {
  it('el administrador externo que pide otra empresa sigue viendo solo la suya', async () => {
    const findMany = jest.fn(async () => []);
    const servicio = montar({ ticket: { findMany } });
    await servicio.listar({ id: 'a', rol: 'ADMINISTRADOR', sedeId: MIA, niveles: [], externa: true }, 20, undefined, {
      sedeId: OTRA,
    });
    expect(findMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ sedeId: MIA }) }));
  });

  it('el grupo puede filtrar por la empresa que elija', async () => {
    const findMany = jest.fn(async () => []);
    const servicio = montar({ ticket: { findMany } });
    await servicio.listar({ id: 't', rol: 'TECNICO', sedeId: MIA, niveles: [] }, 20, undefined, { sedeId: OTRA });
    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ sedeId: OTRA }) }),
    );
  });

  function paraCrear() {
    const tx = {
      consecutivo: { update: jest.fn(async () => ({ valor: 1 })) },
      ubicacion: { findFirst: jest.fn(async () => ({ id: 'u', sedeId: MIA })) },
      equipo: { findFirst: jest.fn(async () => null) },
      ticket: { create: jest.fn() },
    };
    const usuario = {
      findFirst: jest.fn(async () => ({
        id: 'p',
        nombre: 'Ana',
        rol: 'SOLICITANTE',
        externa: true,
        sedeId: MIA,
        servidoresAsignados: [],
        empresasAsignadas: [],
      })),
      findUnique: jest.fn(async () => ({ sedeId: MIA })),
    };
    const prisma = {
      usuario,
      sede: { findMany: jest.fn(async () => []) },
      ubicacion: { findFirst: jest.fn(async () => ({ sedeId: OTRA })) },
      $transaction: jest.fn(async (fn: (cliente: unknown) => unknown) => fn({ ...tx, usuario })),
    };
    return { servicio: montar(prisma), tx };
  }

  it('no deja crear un ticket con una ubicación de otra empresa', async () => {
    const { servicio, tx } = paraCrear();
    await expect(
      servicio.crear('p', { categoriaId: 'c', descripcion: 'No prende el equipo', ubicacionId: 'u2' }),
    ).rejects.toMatchObject({ status: 400 });
    expect(tx.ticket.create).not.toHaveBeenCalled();
  });

  it('no deja crear un ticket con un equipo de otra empresa', async () => {
    const { servicio, tx } = paraCrear();
    await expect(
      servicio.crear('p', { categoriaId: 'c', descripcion: 'No prende el equipo', equipoId: 'e2' }),
    ).rejects.toMatchObject({ status: 400 });
    expect(tx.equipo.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ sedeId: MIA }) }),
    );
    expect(tx.ticket.create).not.toHaveBeenCalled();
  });
});
