import { ReportesService } from './reportes.module';

const SEDE = '22222222-2222-4222-8222-222222222222';

function servicioConEspias() {
  const consultas: Record<string, unknown[]> = {};
  const guardar = (nombre: string, valor: unknown = []) =>
    jest.fn(async (consulta: unknown) => ((consultas[nombre] ??= []).push(consulta), valor));
  const prisma = {
    ticket: {
      groupBy: guardar('groupBy'),
      aggregate: guardar('aggregate', { _avg: { calificacion: 0 }, _count: { calificacion: 0 } }),
      findMany: guardar('findMany'),
      findFirst: guardar('findFirst', null),
      count: guardar('resueltos', 0),
    },
    conversacionIa: { count: guardar('ia', 0) },
    usuario: { findMany: guardar('usuarios', [{ id: 't1', nombre: 'T', rol: 'TECNICO', niveles: [] }]) },
    ordenPreventiva: { findMany: guardar('ordenes') },
  };
  return { servicio: new ReportesService(prisma as never), consultas };
}

describe('los reportes pueden limitarse a una empresa', () => {
  it('el resumen filtra todo por la empresa elegida', async () => {
    const { servicio, consultas } = servicioConEspias();
    await servicio.resumen(SEDE);
    for (const nombre of ['groupBy', 'aggregate', 'findMany', 'ia', 'resueltos']) {
      expect(JSON.stringify(consultas[nombre])).toContain(SEDE);
    }
  });

  it('sin empresa elegida no se limita nada', async () => {
    const { servicio, consultas } = servicioConEspias();
    await servicio.resumen();
    expect(JSON.stringify(consultas.groupBy)).not.toContain('sedeId');
  });

  it('el informe de Excel limita solicitudes y mantenimientos', async () => {
    const { servicio, consultas } = servicioConEspias();
    await servicio.informeExcel('2026-12-01', '2026-12-31', 'Victor', SEDE);
    expect(JSON.stringify(consultas.findMany)).toContain(SEDE);
    expect(JSON.stringify(consultas.ordenes)).toContain(SEDE);
  });

  it('la trazabilidad no encuentra tickets de otra empresa', async () => {
    const { servicio, consultas } = servicioConEspias();
    await expect(servicio.trazabilidadPorNumero('MA-0001', SEDE)).rejects.toBeDefined();
    expect(JSON.stringify(consultas.findFirst)).toContain(SEDE);
  });

  it('el reporte por técnico solo cuenta los tickets de la empresa', async () => {
    const { servicio, consultas } = servicioConEspias();
    await servicio.atencionesPorTecnico(undefined, SEDE);
    expect(JSON.stringify(consultas.findMany)).toContain(SEDE);
  });
});
