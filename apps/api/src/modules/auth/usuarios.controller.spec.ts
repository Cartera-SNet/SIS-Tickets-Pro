import { UsuariosController } from './usuarios.controller';

type Llamada = { donde?: Record<string, unknown>; data?: Record<string, unknown> };

function armar(filas: Record<string, unknown>[] = []) {
  const llamadas: Llamada = {};
  const prisma = {
    usuario: {
      findMany: async (args: { where: Record<string, unknown> }) => {
        llamadas.donde = args.where;
        return filas;
      },
      findUnique: async () => ({
        rol: 'SOLICITANTE',
        sedeId: null,
        areaId: null,
        activo: true,
        esJefeArea: false,
        externa: false,
      }),
      update: async (args: { data: Record<string, unknown> }) => {
        llamadas.data = args.data;
        return { id: 'x', nombre: 'Ana', rol: 'SOLICITANTE', activo: true };
      },
    },
    usuarioNivelAtencion: { deleteMany: async () => ({}), createMany: async () => ({}) },
    historial: { create: async () => ({}) },
    $transaction: async () => [],
  };
  const controlador = new UsuariosController({} as never, prisma as never, {} as never);
  return { controlador, llamadas };
}

const ID_OTRA = '11111111-1111-4111-8111-111111111111';
const ADMIN = { usuario: { id: '22222222-2222-4222-8222-222222222222' } } as never;

describe('lista de usuarios', () => {
  it('por defecto muestra solo las personas activas', async () => {
    const { controlador, llamadas } = armar();
    await controlador.listar();
    expect(llamadas.donde).toMatchObject({ activo: true, deletedAt: null });
  });

  it('«inactivos» trae a quien está desactivado o dado de baja', async () => {
    const { controlador, llamadas } = armar();
    await controlador.listar(undefined, undefined, 'inactivos');
    expect(llamadas.donde).toMatchObject({ OR: [{ activo: false }, { deletedAt: { not: null } }] });
  });

  it('«todos» no filtra por estado', async () => {
    const { controlador, llamadas } = armar();
    await controlador.listar(undefined, undefined, 'todos');
    expect(llamadas.donde).not.toHaveProperty('activo');
    expect(llamadas.donde).not.toHaveProperty('deletedAt');
  });

  it('una persona dada de baja sale como inactiva aunque su «activo» siga en verdadero', async () => {
    const { controlador } = armar([
      { id: 'a', activo: true, deletedAt: new Date() },
      { id: 'b', activo: true, deletedAt: null },
    ]);
    const lista = await controlador.listar(undefined, undefined, 'todos');
    expect(lista.map((fila) => fila.activo)).toEqual([false, true]);
    expect(lista[0]).not.toHaveProperty('deletedAt');
  });
});

describe('activar y desactivar personas', () => {
  it('desactivar guarda la baja', async () => {
    const { controlador, llamadas } = armar();
    await controlador.editar(ID_OTRA, { activo: false }, ADMIN);
    expect(llamadas.data?.activo).toBe(false);
    expect(llamadas.data?.deletedAt).toBeInstanceOf(Date);
  });

  it('activar quita la baja', async () => {
    const { controlador, llamadas } = armar();
    await controlador.editar(ID_OTRA, { activo: true }, ADMIN);
    expect(llamadas.data?.activo).toBe(true);
    expect(llamadas.data?.deletedAt).toBeNull();
  });

  it('cambiar solo el rol no toca la baja', async () => {
    const { controlador, llamadas } = armar();
    await controlador.editar(ID_OTRA, { rol: 'TECNICO' }, ADMIN);
    expect(llamadas.data?.deletedAt).toBeUndefined();
  });

  it('nadie puede desactivarse a sí mismo', async () => {
    const { controlador } = armar();
    await expect(
      controlador.editar('22222222-2222-4222-8222-222222222222', { activo: false }, ADMIN),
    ).rejects.toMatchObject({ status: 403 });
  });
});
