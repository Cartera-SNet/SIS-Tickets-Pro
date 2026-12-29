import { ExternasService } from './externas.service';

describe('desactivar desde Empresas externas', () => {
  it('libera los casos del técnico', async () => {
    const update = jest.fn(async () => ({}));
    const prisma = {
      usuario: {
        findFirst: async () => ({ id: 'u', nombre: 'Luis', rol: 'TECNICO', sedeId: 's', activo: true }),
        update: async () => ({ id: 'u', activo: false }),
      },
      sesion: { deleteMany: async () => ({}) },
      historial: { create: async () => ({}) },
      ticket: { findMany: async () => [{ id: 't', numero: 'MA-1', estado: 'EN_PROCESO' }], update },
    };
    const alLiberarCasos = jest.fn();
    const servicio = new ExternasService(prisma as never, { alLiberarCasos } as never);
    await servicio.cambiarEstado('u', false, 'a');
    expect(update).toHaveBeenCalledWith({ where: { id: 't' }, data: { responsableId: null, estado: 'EN_PROCESO' } });
    expect(alLiberarCasos).toHaveBeenCalledWith(expect.objectContaining({ numeros: ['MA-1'], actorId: 'a' }));
  });
});
