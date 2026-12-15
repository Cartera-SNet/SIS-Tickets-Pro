import { ReportesService } from './reportes.module';

describe('reporte por técnico', () => {
  it('solo incluye a las personas con rol de técnico, no a los administradores', async () => {
    const findMany = jest.fn(async () => []);
    const prisma = { usuario: { findMany }, ticket: { findMany: jest.fn(async () => []) } };
    const servicio = new ReportesService(prisma as never);
    await servicio.atencionesPorTecnico();
    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ rol: 'TECNICO', activo: true, deletedAt: null }) }),
    );
  });
});
