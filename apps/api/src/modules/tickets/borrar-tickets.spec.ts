import { TicketsService } from './tickets.service';

const SUPER = { id: '22222222-2222-4222-8222-222222222222', rol: 'ADMINISTRADOR', superAdmin: true } as never;
const ADMIN_CCM = {
  id: '55555555-5555-4555-8555-555555555555',
  rol: 'ADMINISTRADOR',
  alcance: [{ servidor: 'Campbell', cod: 'CCM' }],
} as never;
const TECNICO = { id: '33333333-3333-4333-8333-333333333333', rol: 'TECNICO' } as never;
const ID_A = '11111111-1111-4111-8111-111111111111';
const ID_B = '44444444-4444-4444-8444-444444444444';

type Fila = { id: string; numero: string; estado?: string };

function armar(existentes: Fila[]) {
  const registro = {
    cambios: [] as { where: Record<string, unknown>; data: Record<string, unknown> }[],
    historial: [] as Record<string, unknown>[],
    avisos: [] as { evento: string; usuarios: string[]; cuerpo: string }[],
    donde: undefined as unknown,
  };
  const prisma = {
    ticket: {
      findMany: async (args: { where: unknown }) => {
        registro.donde = args.where;
        return existentes.map((fila) => ({
          titulo: 'Impresora',
          estado: 'NUEVO',
          responsableId: 'tecnico',
          solicitanteId: 'solicitante',
          asisEstado: null,
          ...fila,
        }));
      },
      updateMany: async (args: { where: Record<string, unknown>; data: Record<string, unknown> }) => {
        registro.cambios.push(args);
        return { count: 1 };
      },
    },
    historial: {
      create: async (args: { data: Record<string, unknown> }) => {
        registro.historial.push(args.data);
        return {};
      },
    },
    usuario: { findFirst: async () => ({ nombre: 'Victor Yepes' }) },
  };
  const avisos = {
    avisar: async (aviso: { evento: string; usuarios: string[]; cuerpo: string }) => {
      registro.avisos.push(aviso);
    },
  };
  const tiempo = { emitir: () => undefined, emitirTicket: () => undefined };
  const servicio = Object.create(TicketsService.prototype) as TicketsService;
  Object.assign(servicio, { prisma, avisos, tiempo });
  return { servicio, registro };
}

describe('cancelar tickets', () => {
  it('un técnico no puede cancelar', async () => {
    const { servicio } = armar([{ id: ID_A, numero: 'MA-0001' }]);
    await expect(servicio.cancelar(TECNICO, [ID_A], 'Se repitió')).rejects.toMatchObject({ status: 403 });
  });

  it('sin motivo no cancela nada', async () => {
    const { servicio, registro } = armar([{ id: ID_A, numero: 'MA-0001' }]);
    await expect(servicio.cancelar(SUPER, [ID_A], '   ')).rejects.toMatchObject({ status: 400 });
    expect(registro.cambios).toHaveLength(0);
  });

  it('conserva el ticket con su motivo, quién lo hizo y avisa a solicitante y técnico', async () => {
    const { servicio, registro } = armar([{ id: ID_A, numero: 'MA-0001', estado: 'ASIGNADO' }]);
    await expect(servicio.cancelar(SUPER, [ID_A, ID_A], ' Se repitió ')).resolves.toEqual({
      cancelados: 1,
      omitidos: 0,
    });
    expect(registro.cambios[0]?.data).toMatchObject({ estado: 'CANCELADO', motivoCancelacion: 'Se repitió' });
    expect(registro.cambios[0]?.data).not.toHaveProperty('deletedAt');
    expect(registro.historial[0]).toMatchObject({
      ticketId: ID_A,
      tipo: 'cancelacion',
      datosNuevos: { motivo: 'Se repitió', canceladoPorNombre: 'Victor Yepes' },
    });
    expect(registro.avisos[0]).toMatchObject({
      evento: 'ticket_cancelado',
      usuarios: ['solicitante', 'tecnico'],
      cuerpo: 'Motivo: Se repitió',
    });
  });

  it('no toca los que ya se cerraron o esperan firma', async () => {
    const { servicio, registro } = armar([
      { id: ID_A, numero: 'MA-0001', estado: 'CERRADO' },
      { id: ID_B, numero: 'MA-0002', estado: 'EN_PROCESO' },
    ]);
    await expect(servicio.cancelar(SUPER, [ID_A, ID_B], 'Se repitió')).resolves.toEqual({
      cancelados: 1,
      omitidos: 1,
    });
    expect(registro.cambios.map((cambio) => cambio.where.id)).toEqual([ID_B]);
  });

  it('si ninguno está en curso lo dice', async () => {
    const { servicio } = armar([{ id: ID_A, numero: 'MA-0001', estado: 'PENDIENTE_DE_FIRMA' }]);
    await expect(servicio.cancelar(SUPER, [ID_A], 'Se repitió')).rejects.toMatchObject({ status: 409 });
  });

  it('un administrador de una sede solo busca entre los tickets de esa sede', async () => {
    const { servicio, registro } = armar([{ id: ID_A, numero: 'MA-0001' }]);
    await servicio.cancelar(ADMIN_CCM, [ID_A], 'Se repitió');
    expect(JSON.stringify(registro.donde)).toContain('CCM');
  });
});
