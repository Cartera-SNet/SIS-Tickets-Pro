jest.mock('./pdf-acta', () => ({ construirPdf: jest.fn() }));

import { FirmaService } from './firma.service';

const MIA = '22222222-2222-4222-8222-222222222222';
const ACTA = '33333333-3333-4333-8333-333333333333';

describe('las actas de otra empresa no se abren desde una empresa externa', () => {
  function servicio(encontrada: unknown) {
    const findFirst = jest.fn(async () => encontrada);
    const prisma = { acta: { findFirst, findUnique: jest.fn(async () => null) } };
    const s = new FirmaService(prisma as never, {} as never, {} as never, {} as never, {} as never);
    return { s, findFirst };
  }
  const externo = { id: 'u', rol: 'ADMINISTRADOR', sedeId: MIA, niveles: [], externa: true } as never;

  it('el detalle de un acta ajena responde «no encontrada»', async () => {
    const { s, findFirst } = servicio(null);
    await expect(s.detalle(externo, ACTA)).rejects.toMatchObject({ response: { code: 'not_found' } });
    expect(JSON.stringify(findFirst.mock.calls[0])).toContain(MIA);
  });

  it('el PDF y las firmas de un acta ajena tampoco', async () => {
    const { s } = servicio(null);
    await expect(s.leerPdf(externo, ACTA)).rejects.toBeDefined();
    await expect(s.pedirCodigo(externo, ACTA)).rejects.toBeDefined();
    await expect(s.crearEnlace(externo, ACTA)).rejects.toBeDefined();
  });

  it('el grupo no tiene ese límite', async () => {
    const { s, findFirst } = servicio(null);
    const grupo = { id: 'g', rol: 'ADMINISTRADOR', sedeId: MIA, niveles: [], externa: false } as never;
    await s.detalle(grupo, ACTA).catch(() => undefined);
    expect(findFirst).not.toHaveBeenCalled();
  });
});
