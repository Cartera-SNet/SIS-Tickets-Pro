jest.mock('../actas/actas.module', () => ({ ActasService: class {} }));
import { PreventivoService } from './preventivo.service';

const MIA = '22222222-2222-4222-8222-222222222222';
const OTRA = '11111111-1111-4111-8111-111111111111';
const externo = { id: 'u1', rol: 'ADMINISTRADOR', sedeId: MIA, niveles: [], externa: true } as never;

function servicio() {
  const consultas: Record<string, unknown[]> = {};
  const espia = (nombre: string, valor: unknown = []) =>
    jest.fn(async (consulta: unknown) => ((consultas[nombre] ??= []).push(consulta), valor));
  const prisma = {
    equipo: { findMany: espia('equipos'), findFirst: espia('equipo', null), count: espia('conteo', 0) },
    ordenPreventiva: { findMany: espia('ordenes'), findFirst: espia('orden', null), count: espia('conteoOrdenes', 0) },
    planPreventivo: { findMany: espia('planes') },
    area: { findMany: espia('areas') },
    usuario: { findMany: espia('usuarios') },
  };
  return { servicio: new PreventivoService(prisma as never, {} as never, {} as never), consultas };
}

describe('el mantenimiento preventivo de una empresa externa no toca otras empresas', () => {
  it('equipos, calendario e historial quedan en la empresa', async () => {
    const { servicio: s, consultas } = servicio();
    await s.equipos(MIA);
    await s.calendario('2026-12', MIA);
    await expect(s.historialEquipo(OTRA, MIA)).rejects.toBeDefined();
    expect(JSON.stringify(consultas.equipos)).toContain(MIA);
    expect(JSON.stringify(consultas.ordenes)).toContain(MIA);
    expect(JSON.stringify(consultas.equipo)).toContain(MIA);
  });

  it('una orden de otra empresa no se encuentra', async () => {
    const { servicio: s, consultas } = servicio();
    await expect(s.orden(OTRA, MIA)).rejects.toBeDefined();
    expect(JSON.stringify(consultas.orden)).toContain(MIA);
  });

  it('una persona externa no puede ejecutar una orden ajena', async () => {
    const { servicio: s, consultas } = servicio();
    await expect(s.ejecutar(externo, OTRA, [])).rejects.toBeDefined();
    expect(JSON.stringify(consultas.orden)).toContain(MIA);
  });

  it('sin empresa elegida (grupo) no se limita', async () => {
    const { servicio: s, consultas } = servicio();
    await s.equipos();
    expect(JSON.stringify(consultas.equipos)).not.toContain('sedeId');
  });
});
