import { InventarioService } from './inventario.module';

const MIA = '22222222-2222-4222-8222-222222222222';

function servicio() {
  const consultas: Record<string, unknown[]> = {};
  const espia = (nombre: string, valor: unknown = []) =>
    jest.fn(async (consulta: unknown) => ((consultas[nombre] ??= []).push(consulta), valor));
  const prisma = {
    equipo: { findMany: espia('equipos') },
    empresa: { findMany: espia('empresas') },
    inventarioEsquema: { findMany: espia('esquemas'), findFirst: espia('esquema', null) },
  };
  return { servicio: new InventarioService(prisma as never), consultas };
}

describe('el inventario de una empresa externa no muestra equipos de otras', () => {
  it('la lista de equipos queda limitada a la empresa', async () => {
    const { servicio: s, consultas } = servicio();
    await s.listarEquipos(undefined, undefined, MIA);
    expect(JSON.stringify(consultas.equipos)).toContain(MIA);
  });

  it('las empresas y los esquemas también', async () => {
    const { servicio: s, consultas } = servicio();
    await s.empresas(MIA);
    await s.esquemas(undefined, MIA);
    expect(JSON.stringify(consultas.empresas)).toContain(MIA);
    expect(JSON.stringify(consultas.esquemas)).toContain(MIA);
  });

  it('un esquema de otra empresa no se encuentra', async () => {
    const { servicio: s } = servicio();
    await expect(s.esquema('33333333-3333-4333-8333-333333333333', MIA)).rejects.toBeDefined();
  });

  it('crear un equipo en un esquema de otra empresa se rechaza', async () => {
    const { servicio: s } = servicio();
    await expect(
      s.crearEquipo({ esquemaId: '33333333-3333-4333-8333-333333333333', valores: {} } as never, MIA),
    ).rejects.toBeDefined();
  });

  it('sin empresa elegida (grupo) no se limita', async () => {
    const { servicio: s, consultas } = servicio();
    await s.listarEquipos();
    expect(JSON.stringify(consultas.equipos)).not.toContain('sedeId');
  });
});
