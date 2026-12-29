import { AuthService } from './auth.service';

function montar(prisma: object) {
  return new AuthService(prisma as never, {} as never, {} as never, {} as never, {} as never);
}

describe('correo de la cuenta', () => {
  it('la persona no puede cambiar el correo de su cuenta', async () => {
    const update = jest.fn();
    const servicio = montar({
      usuario: {
        findUniqueOrThrow: async () => ({ id: 'u', sedeId: 's', correoNotificaciones: 'ana@x.com' }),
        update,
      },
    });
    await expect(
      servicio.guardarPerfil('u', { correoNotificaciones: 'otra@x.com', ubicacionHabitualId: 'l' }),
    ).rejects.toMatchObject({ status: 403 });
    expect(update).not.toHaveBeenCalled();
  });

  it('Esculapio no busca cuentas por el correo de avisos', async () => {
    const findFirst = jest.fn(async () => null);
    const servicio = montar({
      usuario: { findFirst, create: async ({ data }: { data: object }) => ({ id: 'n', ...data }) },
      tipoPersonal: { findFirst: async () => ({ id: 't' }) },
    });
    const buscar = (servicio as unknown as { buscarOCrearEsculapio: (e: object) => Promise<{ id: string }> })
      .buscarOCrearEsculapio.bind(servicio);
    const cuenta = await buscar({ usuario: 'ana@x.com', servidor: 'S', nombre: 'Ana', sedeId: 's' });
    expect(cuenta.id).toBe('n');
    expect(JSON.stringify(findFirst.mock.calls)).not.toContain('correoNotificaciones');
  });
});
