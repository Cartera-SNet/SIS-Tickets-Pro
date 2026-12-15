import { TicketsService } from './tickets.service';

const ADMIN = { id: '22222222-2222-4222-8222-222222222222', rol: 'ADMINISTRADOR' } as never;
const TECNICO = { id: '33333333-3333-4333-8333-333333333333', rol: 'TECNICO' } as never;
const ID_A = '11111111-1111-4111-8111-111111111111';
const ID_B = '44444444-4444-4444-8444-444444444444';

function armar(existentes: { id: string; numero: string }[]) {
  const registro: { actualizado?: Record<string, unknown>; historial?: Record<string, unknown>[]; donde?: unknown } =
    {};
  const prisma = {
    ticket: {
      findMany: async (args: { where: unknown }) => {
        registro.donde = args.where;
        return existentes.map((fila) => ({ ...fila, titulo: 'x', estado: 'NUEVO', nivel: 'N1', responsableId: null }));
      },
      updateMany: (args: { data: Record<string, unknown> }) => {
        registro.actualizado = args.data;
        return Promise.resolve({ count: existentes.length });
      },
    },
    historial: {
      createMany: (args: { data: Record<string, unknown>[] }) => {
        registro.historial = args.data;
        return Promise.resolve({ count: args.data.length });
      },
    },
    usuario: { findFirst: async () => ({ nombre: 'Victor Yepes' }) },
    $transaction: async (pasos: Promise<unknown>[]) => Promise.all(pasos),
  };
  const servicio = new TicketsService(prisma as never, {} as never, {} as never, {} as never, {} as never);
  return { servicio, registro };
}

describe('borrar tickets', () => {
  it('un técnico no puede borrar', async () => {
    const { servicio } = armar([{ id: ID_A, numero: 'MA-0001' }]);
    await expect(servicio.borrar(TECNICO, [ID_A], 'Confirmar')).rejects.toMatchObject({ status: 403 });
  });

  it('sin escribir Confirmar no borra nada', async () => {
    const { servicio, registro } = armar([{ id: ID_A, numero: 'MA-0001' }]);
    await expect(servicio.borrar(ADMIN, [ID_A], 'borrar')).rejects.toMatchObject({ status: 400 });
    expect(registro.actualizado).toBeUndefined();
  });

  it('acepta Confirmar sin importar mayúsculas ni espacios', async () => {
    const { servicio } = armar([{ id: ID_A, numero: 'MA-0001' }]);
    await expect(servicio.borrar(ADMIN, [ID_A], '  CONFIRMAR ')).resolves.toEqual({ borrados: 1 });
  });

  it('guarda la baja, quién la hizo y deja el rastro en el historial', async () => {
    const { servicio, registro } = armar([
      { id: ID_A, numero: 'MA-0001' },
      { id: ID_B, numero: 'MA-0002' },
    ]);
    const resultado = await servicio.borrar(ADMIN, [ID_A, ID_B, ID_A], 'Confirmar');
    expect(resultado).toEqual({ borrados: 2 });
    expect(registro.actualizado?.deletedAt).toBeInstanceOf(Date);
    expect(registro.actualizado?.borradoPorId).toBe('22222222-2222-4222-8222-222222222222');
    expect(registro.historial).toHaveLength(2);
    expect(registro.historial?.[0]).toMatchObject({
      ticketId: ID_A,
      tipo: 'ticket_borrado',
      usuarioId: '22222222-2222-4222-8222-222222222222',
    });
    expect(registro.historial?.[0]?.datosNuevos).toMatchObject({ borradoPorNombre: 'Victor Yepes' });
  });

  it('solo busca tickets que todavía no estaban borrados', async () => {
    const { servicio, registro } = armar([]);
    await expect(servicio.borrar(ADMIN, [ID_A], 'Confirmar')).resolves.toEqual({ borrados: 0 });
    expect(registro.donde).toMatchObject({ deletedAt: null });
  });
});
