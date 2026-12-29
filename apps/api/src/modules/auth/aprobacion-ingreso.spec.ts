import { AuthService } from './auth.service';
import { describirCambio } from './usuarios.controller';

function montar(previo: { estadoAprobacion: string } | null) {
  const update = jest.fn(async ({ data }: { data: object }) => ({ id: 'u', ...data }));
  const create = jest.fn(async () => ({}));
  const prisma = { usuario: { findUnique: async () => previo, update }, historial: { create } };
  const servicio = new AuthService(prisma as never, {} as never, {} as never, {} as never, {} as never);
  return { servicio, update, create };
}

describe('aprobación de ingreso', () => {
  it('aprueba y deja constancia de quién lo hizo', async () => {
    const { servicio, create } = montar({ estadoAprobacion: 'PENDIENTE' });
    await expect(servicio.cambiarAprobacion('u', 'APROBADO', 'a')).resolves.toEqual({
      id: 'u',
      estadoAprobacion: 'APROBADO',
    });
    expect(create).toHaveBeenCalledWith({
      data: expect.objectContaining({ usuarioId: 'a', datosNuevos: { usuarioId: 'u', estadoAprobacion: 'APROBADO' } }),
    });
  });

  it('nadie cambia su propia cuenta', async () => {
    const { servicio, update } = montar({ estadoAprobacion: 'APROBADO' });
    await expect(servicio.cambiarAprobacion('a', 'RECHAZADO', 'a')).rejects.toMatchObject({ status: 403 });
    expect(update).not.toHaveBeenCalled();
  });

  it('una persona que no existe da 404', async () => {
    await expect(montar(null).servicio.cambiarAprobacion('x', 'APROBADO', 'a')).rejects.toMatchObject({
      status: 404,
    });
  });

  it('el historial lo explica en palabras simples', () => {
    expect(describirCambio('usuario', { estadoAprobacion: 'PENDIENTE' }, { estadoAprobacion: 'RECHAZADO' })).toContain(
      'Se rechazó el ingreso.',
    );
  });
});
