import { TicketsService } from './tickets.service';

const actor = { id: 'u1', rol: 'SOLICITANTE' as const, sedeId: null, niveles: [] };

function montar(ticket: unknown = { id: 't1', numero: 'MA-0030', titulo: 'ALGO' }) {
  const prisma = {
    ticket: {
      findMany: jest.fn(async () => [
        { id: 't1', numero: 'MA-0030', descripcion: 'Tipos: Hardware\n\nNo prende el monitor' },
      ]),
      findFirst: jest.fn(async () => ticket),
      update: jest.fn(async () => ({})),
    },
    historial: { create: jest.fn(async () => ({})) },
  };
  const servicio = new TicketsService(prisma as never, {} as never, {} as never, {} as never, {} as never);
  return { servicio, prisma };
}

describe('título del ticket', () => {
  it('pide el título solo de los tickets propios abiertos que no lo tienen', async () => {
    const { servicio, prisma } = montar();
    const resultado = await servicio.sinTitulo(actor);
    const filtro = (prisma.ticket.findMany.mock.calls[0] as unknown as [{ where: Record<string, unknown> }])[0].where;
    expect(filtro).toMatchObject({ solicitanteId: 'u1', tituloConfirmado: false, deletedAt: null });
    expect(JSON.stringify(filtro)).toContain('CERRADO');
    expect(resultado.items[0]).toEqual({ id: 't1', numero: 'MA-0030', descripcion: 'No prende el monitor' });
  });

  it('guarda el título en mayúsculas y lo da por confirmado', async () => {
    const { servicio, prisma } = montar();
    const resultado = await servicio.ponerTitulo(actor, 't1', '  no tengo red  en el pc ');
    expect(resultado.titulo).toBe('NO TENGO RED EN EL PC');
    expect(prisma.ticket.update).toHaveBeenCalledWith({
      where: { id: 't1' },
      data: { titulo: 'NO TENGO RED EN EL PC', tituloConfirmado: true },
    });
    expect(prisma.historial.create).toHaveBeenCalled();
  });

  it('no deja poner título a un ticket ajeno', async () => {
    const { servicio } = montar(null);
    await expect(servicio.ponerTitulo(actor, 't1', 'UN TITULO')).rejects.toMatchObject({ status: 404 });
  });

  it('rechaza un título demasiado corto', async () => {
    const { servicio } = montar();
    await expect(servicio.ponerTitulo(actor, 't1', ' a ')).rejects.toMatchObject({ status: 400 });
  });
});
