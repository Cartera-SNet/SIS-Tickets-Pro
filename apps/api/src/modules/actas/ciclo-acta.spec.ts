jest.mock('./pdf-acta', () => ({ construirPdf: jest.fn() }));

import { TicketsService } from '../tickets/tickets.service';
import { ActasService } from './actas.module';
import { actaAdmiteFirma, motivoSinActa, puedeGenerarActa } from './ciclo-acta';
import { FirmaService } from './firma.service';

const TECNICO = { id: 'tec', rol: 'TECNICO', sedeId: 's', niveles: ['N2'] } as never;
const SOLICITANTE = { id: 'sol', rol: 'SOLICITANTE', sedeId: 's', niveles: [] } as never;
const tiempo = { emitir: jest.fn(), emitirTicket: jest.fn() };
const avisos = { avisar: jest.fn(async () => undefined), idsAdministradores: jest.fn(async () => []) };

describe('reglas del acta', () => {
  it('solo la genera el técnico del caso o un administrador', () => {
    expect(puedeGenerarActa({ id: 'tec', rol: 'TECNICO' }, 'tec')).toBe(true);
    expect(puedeGenerarActa({ id: 'otro', rol: 'TECNICO' }, 'tec')).toBe(false);
    expect(puedeGenerarActa({ id: 'sol', rol: 'SOLICITANTE' }, 'tec')).toBe(false);
    expect(puedeGenerarActa({ id: 'adm', rol: 'ADMINISTRADOR' }, 'tec')).toBe(true);
  });

  it('se genera al terminar la atención y una sola a la vez', () => {
    expect(motivoSinActa({ estado: 'EN_PROCESO', responsableId: 'tec' })).toBeNull();
    expect(motivoSinActa({ estado: 'CERRADO', responsableId: 'tec' })).not.toBeNull();
    expect(motivoSinActa({ estado: 'EN_PROCESO', responsableId: null })).not.toBeNull();
    expect(
      motivoSinActa({ estado: 'EN_PROCESO', responsableId: 'tec', previa: { estado: 'PENDIENTE_DE_FIRMA' }, nuevaVersion: true }),
    ).not.toBeNull();
  });

  it('tras un rechazo se puede crear una versión nueva', () => {
    const previa = { estado: 'FIRMA_RECHAZADA' };
    expect(motivoSinActa({ estado: 'EN_SITIO', responsableId: 'tec', previa })).not.toBeNull();
    expect(motivoSinActa({ estado: 'EN_SITIO', responsableId: 'tec', previa, nuevaVersion: true })).toBeNull();
  });

  it('un acta terminada o de un caso cerrado no admite firma', () => {
    expect(actaAdmiteFirma({ estado: 'PENDIENTE_DE_FIRMA', ticket: { estado: 'PENDIENTE_DE_FIRMA' } })).toBe(true);
    expect(actaAdmiteFirma({ estado: 'FIRMA_RECHAZADA', ticket: { estado: 'EN_SITIO' } })).toBe(false);
    expect(actaAdmiteFirma({ estado: 'PENDIENTE_DE_FIRMA', ticket: { estado: 'CERRADO' } })).toBe(false);
    expect(
      actaAdmiteFirma({ estado: 'PENDIENTE_DE_FIRMA', ticket: { estado: 'PENDIENTE_DE_FIRMA', deletedAt: new Date() } }),
    ).toBe(false);
  });
});

describe('generar el acta', () => {
  const entrada = { ticketId: 't', diagnostico: 'Falla', actividades: 'Cambio', estadoFinal: 'Operativo' };

  function montar(actas: object[] = []) {
    const ticket = {
      id: 't',
      numero: 'MA-1',
      nivel: 'N2',
      estado: 'EN_SITIO',
      responsableId: 'tec',
      solicitante: { id: 'sol', nombre: 'Ana' },
      responsable: { id: 'tec', nombre: 'Luis' },
      adjuntos: [],
      historial: [],
      actas,
      fechaCreacion: new Date(),
      updatedAt: new Date(),
    };
    const prisma = {
      ticket: { findFirst: jest.fn(async () => ticket), updateMany: jest.fn(async () => ({ count: 1 })) },
      acta: { create: jest.fn(async ({ data }: { data: object }) => ({ id: 'nueva', ...data })) },
      historial: { create: jest.fn() },
      consecutivo: { upsert: jest.fn(), update: jest.fn(async () => ({ valor: 1 })) },
      $transaction: jest.fn(async (fn: (tx: unknown) => unknown): Promise<unknown> => fn(prisma)),
    };
    const servicio = new ActasService(prisma as never, avisos as never, tiempo as never, {} as never);
    return { servicio, prisma };
  }

  it('el solicitante no puede generarla', async () => {
    const { servicio } = montar();
    await expect(servicio.generar(SOLICITANTE, entrada)).rejects.toMatchObject({ status: 403 });
  });

  it('deja el caso esperando la firma', async () => {
    const { servicio, prisma } = montar();
    await expect(servicio.generar(TECNICO, entrada)).resolves.toMatchObject({ version: 1, ticketEstado: 'PENDIENTE_DE_FIRMA' });
    expect(prisma.ticket.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ estado: 'PENDIENTE_DE_FIRMA' }) }),
    );
  });

  it('la versión nueva conserva el número', async () => {
    const { servicio } = montar([{ numero: 'AC-0009', version: 1, estado: 'FIRMA_RECHAZADA' }]);
    await expect(servicio.generar(TECNICO, { ...entrada, nuevaVersion: true })).resolves.toMatchObject({
      numero: 'AC-0009',
      version: 2,
    });
  });
});

describe('enlaces de firma', () => {
  function montar(estadoActa: string) {
    const acta = {
      id: 'a',
      numero: 'AC-1',
      estado: estadoActa,
      ticketId: 't',
      ordenId: null,
      firmas: [{ rol: 'TECNICO', resultado: 'FIRMO', firmanteId: 'tec' }],
      ticket: { id: 't', estado: 'PENDIENTE_DE_FIRMA', responsableId: 'tec', solicitante: { id: 'sol' } },
      orden: null,
    };
    const prisma = {
      tokenFirma: {
        findUnique: jest.fn(async () => ({ id: 'k', usado: false, vence: new Date(Date.now() + 60_000), acta })),
        updateMany: jest.fn(async () => ({ count: 1 })),
      },
      codigoFirma: { updateMany: jest.fn(async () => ({ count: 0 })) },
      acta: { updateMany: jest.fn(async () => ({ count: 1 })) },
      firma: { create: jest.fn() },
      ticket: { update: jest.fn() },
      historial: { create: jest.fn() },
    };
    const servicio = new FirmaService(prisma as never, avisos as never, {} as never, {} as never, tiempo as never);
    return { servicio, prisma };
  }

  it('un enlace de un acta terminada ya no sirve', async () => {
    const { servicio, prisma } = montar('CERRADO_CON_ACTA');
    await expect(servicio.verPublico('x')).rejects.toMatchObject({ status: 404 });
    expect(prisma.tokenFirma.updateMany).toHaveBeenCalledWith({ where: { actaId: 'a', usado: false }, data: { usado: true } });
  });

  it('al rechazar se invalidan todos los enlaces', async () => {
    const { servicio, prisma } = montar('PENDIENTE_DE_FIRMA');
    await servicio.rechazarPublico('x', 'Sigue fallando', { header: () => 'web' } as never);
    expect(prisma.tokenFirma.updateMany).toHaveBeenCalledWith({ where: { actaId: 'a', usado: false }, data: { usado: true } });
    expect(prisma.codigoFirma.updateMany).toHaveBeenCalled();
  });
});

describe('confirmar con un acta pendiente', () => {
  function montar() {
    const prisma = {
      ticket: {
        findFirst: jest.fn(async () => ({
          id: 't',
          estado: 'VALIDACION',
          solicitanteId: 'sol',
          responsableId: 'tec',
          historial: [],
          actas: [{ id: 'a' }],
        })),
        updateMany: jest.fn(async () => ({ count: 1 })),
      },
      acta: { updateMany: jest.fn(async () => ({ count: 1 })) },
      firma: { create: jest.fn() },
      tokenFirma: { updateMany: jest.fn() },
      codigoFirma: { updateMany: jest.fn() },
      historial: { create: jest.fn() },
    };
    const servicio = new TicketsService(prisma as never, avisos as never, tiempo as never, {} as never, {} as never);
    jest.spyOn(servicio, 'comentar').mockResolvedValue({} as never);
    return { servicio, prisma };
  }

  it('no cierra el caso: espera la firma', async () => {
    const { servicio } = montar();
    await expect(servicio.confirmar(SOLICITANTE, 't', { confirmar: true, calificacion: 5 })).resolves.toMatchObject({
      estado: 'PENDIENTE_DE_FIRMA',
    });
  });

  it('al reabrir, el acta queda rechazada y sin enlaces', async () => {
    const { servicio, prisma } = montar();
    await servicio.confirmar(SOLICITANTE, 't', { confirmar: false, comentario: 'No funciona' });
    expect(prisma.acta.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ data: { estado: 'FIRMA_RECHAZADA' } }),
    );
    expect(prisma.tokenFirma.updateMany).toHaveBeenCalled();
  });
});
