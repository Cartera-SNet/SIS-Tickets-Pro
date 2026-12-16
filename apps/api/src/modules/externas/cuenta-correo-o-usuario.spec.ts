import { ExternasService } from './externas.service';

function armar() {
  const guardados: Record<string, unknown>[] = [];
  const prisma = {
    sede: { findFirst: async () => ({ id: 's1' }) },
    tipoPersonal: { findFirst: async () => ({ id: 't1' }) },
    invitacionCuenta: { updateMany: async () => ({ count: 0 }), create: async () => ({}) },
    usuario: {
      findFirst: async () => null,
      create: async ({ data }: { data: Record<string, unknown> }) => {
        guardados.push(data);
        return { id: 'u9' };
      },
      update: async () => ({}),
    },
    $transaction: async (pasos: unknown[]) => Promise.all(pasos),
  };
  return { servicio: new ExternasService(prisma as never), guardados };
}

const base = { empresaId: 's1', nombres: 'Ana', apellidos: 'Pérez', modo: 'ENLACE' as const };

describe('una cuenta externa necesita correo o usuario (al menos uno)', () => {
  it('sin correo ni usuario se rechaza', async () => {
    const { servicio, guardados } = armar();
    await expect(servicio.crearCuenta({ ...base })).rejects.toMatchObject({ status: 400 });
    await expect(servicio.crearCuenta({ ...base, correo: '  ', usuario: ' ' })).rejects.toMatchObject({ status: 400 });
    expect(guardados).toHaveLength(0);
  });

  it('solo con usuario se crea, sin correo', async () => {
    const { servicio, guardados } = armar();
    await servicio.crearCuenta({ ...base, usuario: 'aperez' });
    expect(guardados[0]).toMatchObject({ usuarioLocal: 'aperez', correoNotificaciones: null });
  });

  it('solo con correo se crea, sin usuario', async () => {
    const { servicio, guardados } = armar();
    await servicio.crearCuenta({ ...base, correo: 'Ana@X.com' });
    expect(guardados[0]).toMatchObject({ correoNotificaciones: 'ana@x.com', usuarioLocal: null });
  });

  it('un correo mal escrito se rechaza aunque haya usuario', async () => {
    const { servicio } = armar();
    await expect(servicio.crearCuenta({ ...base, correo: 'no-es-correo', usuario: 'aperez' })).rejects.toMatchObject({
      status: 400,
    });
  });
});
