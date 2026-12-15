import { DominiosService } from './dominios.service';

function armar() {
  const filas: { id: string; dominio: string; sedeId: string | null; activo: boolean }[] = [];
  const prisma = {
    dominioPermitido: {
      create: async ({ data }: { data: { dominio: string; sedeId: string | null } }) => {
        if (filas.some((f) => f.dominio === data.dominio)) {
          const { Prisma } = await import('@prisma/client');
          throw new Prisma.PrismaClientKnownRequestError('dup', { code: 'P2002', clientVersion: 'x' });
        }
        const fila = { id: `d${filas.length + 1}`, activo: true, ...data };
        filas.push(fila);
        return fila;
      },
      findUnique: async ({ where }: { where: { id: string } }) => filas.find((f) => f.id === where.id) ?? null,
      update: async ({ where, data }: { where: { id: string }; data: object }) =>
        Object.assign(
          filas.find((f) => f.id === where.id)!,
          data,
        ),
      delete: async ({ where }: { where: { id: string } }) => {
        filas.splice(
          filas.findIndex((f) => f.id === where.id),
          1,
        );
      },
    },
    sede: {
      findFirst: async ({ where }: { where: { id: string } }) => (where.id === 'sede-ok' ? { id: 'sede-ok' } : null),
    },
  };
  return { servicio: new DominiosService(prisma as never), filas };
}

describe('administración de dominios', () => {
  it('guarda el dominio limpio y en minúsculas', async () => {
    const { servicio, filas } = armar();
    await servicio.crear({ dominio: ' @Salud-Net.COM ', sedeId: 'sede-ok' }, 'admin');
    expect(filas[0]).toMatchObject({ dominio: 'salud-net.com', sedeId: 'sede-ok' });
  });

  it('no deja agregar correos públicos ni textos que no son un dominio', async () => {
    const { servicio, filas } = armar();
    await expect(servicio.crear({ dominio: 'gmail.com' }, 'admin')).rejects.toMatchObject({ status: 400 });
    await expect(servicio.crear({ dominio: '@Outlook.com' }, 'admin')).rejects.toMatchObject({ status: 400 });
    await expect(servicio.crear({ dominio: 'hola' }, 'admin')).rejects.toMatchObject({ status: 400 });
    expect(filas).toHaveLength(0);
  });

  it('un dominio repetido avisa; una empresa que no existe se rechaza', async () => {
    const { servicio } = armar();
    await servicio.crear({ dominio: 'empresa.com' }, 'admin');
    await expect(servicio.crear({ dominio: 'EMPRESA.com' }, 'admin')).rejects.toMatchObject({ status: 409 });
    await expect(servicio.crear({ dominio: 'otra.com', sedeId: 'no-existe' }, 'admin')).rejects.toMatchObject({
      status: 400,
    });
  });

  it('se puede apagar, cambiar de empresa y quitar', async () => {
    const { servicio, filas } = armar();
    const { id } = await servicio.crear({ dominio: 'empresa.com' }, 'admin');
    await servicio.editar(id, { activo: false, sedeId: 'sede-ok' }, 'admin');
    expect(filas[0]).toMatchObject({ activo: false, sedeId: 'sede-ok' });
    await servicio.editar(id, { sedeId: null }, 'admin');
    expect(filas[0]!.sedeId).toBeNull();
    await servicio.eliminar(id, 'admin');
    expect(filas).toHaveLength(0);
    await expect(servicio.eliminar(id, 'admin')).rejects.toMatchObject({ status: 404 });
  });
});
