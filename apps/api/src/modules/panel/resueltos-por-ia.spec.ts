import { PanelService } from './panel.module';

function armar() {
  const consultas: Record<string, { where: Record<string, unknown> }[]> = {};
  const contar = (nombre: string, valor = 0) =>
    jest.fn(async (consulta: { where: Record<string, unknown> }) => ((consultas[nombre] ??= []).push(consulta), valor));
  const prisma = {
    ticket: {
      count: jest.fn(async (consulta: { where: Record<string, unknown> }) => {
        (consultas.ticket ??= []).push(consulta);
        return consulta.where.asisEstado === 'RESUELTO' ? 3 : 0;
      }),
      groupBy: jest.fn(async () => []),
      findMany: jest.fn(async () => []),
    },
    acta: { count: contar('acta') },
    ordenPreventiva: { count: contar('orden') },
    categoria: { findMany: jest.fn(async () => []) },
  };
  return { servicio: new PanelService(prisma as never), consultas };
}

describe('«Resueltos por IA hoy»', () => {
  it('cuenta los tickets que ASIS resolvió hoy (hora de Colombia) y de la empresa que se mira', async () => {
    const { servicio, consultas } = armar();
    const resumen = await servicio.resumen('sede-1');
    expect(resumen.resueltosPorIaHoy).toBe(3);
    const consulta = consultas.ticket!.find((fila) => fila.where.asisEstado === 'RESUELTO')!;
    expect(consulta.where).toMatchObject({ deletedAt: null, sedeId: 'sede-1' });
    const desde = (consulta.where.fechaResolucion as { gte: Date }).gte;
    // Medianoche de Bogotá = 05:00 UTC.
    expect(desde.getUTCHours()).toBe(5);
    expect(desde.getUTCMinutes()).toBe(0);
  });
});
