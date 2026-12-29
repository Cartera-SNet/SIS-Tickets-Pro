import { PanelService } from './panel.module';

function montar() {
  const llamadas = {
    tickets: [] as { where: Record<string, unknown> }[],
    usuarios: [] as { where: Record<string, unknown> }[],
  };
  const prisma = {
    ticket: {
      count: jest.fn(async (args: { where: Record<string, unknown> }) => {
        llamadas.tickets.push(args);
        return 0;
      }),
      findMany: jest.fn(async (args: { where: Record<string, unknown> }) => {
        llamadas.tickets.push(args);
        return [];
      }),
      groupBy: jest.fn(async () => []),
    },
    acta: {
      findMany: jest.fn(async () => [
        { id: 'x1', ticketId: 't1', ordenId: null },
        { id: 'x2', ticketId: 't1', ordenId: null },
      ]),
    },
    usuario: {
      findMany: jest.fn(async (args: { where: Record<string, unknown> }) => {
        llamadas.usuarios.push(args);
        return [{ id: 'u1', nombre: 'Carlos Ruiz' }];
      }),
      count: jest.fn(async (args: { where: Record<string, unknown> }) => {
        llamadas.usuarios.push(args);
        return 0;
      }),
    },
  };
  const servicio = new PanelService(prisma as never);
  return { servicio, llamadas, prisma };
}

const admin = { id: 'a1', rol: 'ADMINISTRADOR', sedeId: null, niveles: [] } as never;

describe('panel del administrador', () => {
  it('la carga de técnicos y el aviso de «sin niveles» dejan fuera a las personas borradas', async () => {
    const { servicio, llamadas } = montar();
    await servicio.mio(admin);
    expect(llamadas.usuarios.length).toBeGreaterThanOrEqual(2);
    for (const llamada of llamadas.usuarios) {
      expect(llamada.where).toMatchObject({ activo: true, deletedAt: null });
    }
  });

  it('«Sin asignar» no cuenta los casos que ASIS todavía está atendiendo', async () => {
    const { servicio, llamadas } = montar();
    await servicio.mio(admin);
    const sinAsignar = llamadas.tickets.filter(
      (llamada) => llamada.where.responsableId === null && llamada.where.OR !== undefined,
    );
    expect(sinAsignar.length).toBe(2);
    for (const llamada of sinAsignar) {
      expect(llamada.where.OR).toEqual([{ asisEstado: null }, { asisEstado: { not: 'ATENDIENDO' } }]);
    }
  });

  it('cuenta las firmas rechazadas una vez por ticket aunque el ticket ya volvió a EN_SITIO', async () => {
    const { servicio, prisma } = montar();
    const panel = await servicio.mio(admin);
    expect(panel).toHaveProperty('firmasRechazadas', 1);
    expect(JSON.stringify(prisma.acta.findMany.mock.calls[0])).toContain('FIRMA_RECHAZADA');
  });

  it('cuenta aparte los casos donde la persona pidió técnico y nadie los atiende', async () => {
    const { servicio, llamadas } = montar();
    const panel = await servicio.mio(admin);
    expect(panel).toHaveProperty('pidenTecnico', 0);
    const pidenTecnico = llamadas.tickets.find(
      (llamada) => (llamada.where.asisEstado as { in?: string[] } | undefined)?.in !== undefined,
    );
    expect(pidenTecnico?.where).toMatchObject({
      responsableId: null,
      asisEstado: { in: ['TECNICO_SOLICITADO', 'DERIVADO'] },
    });
  });
});
