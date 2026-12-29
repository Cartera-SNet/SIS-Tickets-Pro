import type { Request } from 'express';
import { NotificacionesController } from './notificaciones.controller';

describe('GET /api/notificaciones/sin-leer', () => {
  it('devuelve solo los avisos de la persona que ella no ha leído, con el total', async () => {
    const filas = [
      { id: 'n1', titulo: 'MA-0023 necesita un técnico', cuerpo: 'x', fecha: new Date(), evento: 'tecnico:1' },
    ];
    const prisma = {
      notificacion: {
        count: jest.fn().mockResolvedValue(3),
        findMany: jest.fn().mockResolvedValue(filas),
      },
    };
    const controlador = new NotificacionesController(prisma as never);
    const resultado = await controlador.sinLeer({ usuario: { id: 'u1' } } as unknown as Request);
    expect(resultado).toEqual({ total: 3, items: filas.map((fila) => ({ ...fila, enlace: null })) });
    const donde = { usuarioId: 'u1', lecturas: { none: { usuarioId: 'u1' } } };
    expect(prisma.notificacion.count).toHaveBeenCalledWith({ where: donde });
    expect(prisma.notificacion.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: donde, take: 20 }));
  });
});
