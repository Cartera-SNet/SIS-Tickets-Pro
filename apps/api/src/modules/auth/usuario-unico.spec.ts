import { ForbiddenException } from '@nestjs/common';
import { AuthService } from './auth.service';

type Fila = {
  id: string;
  usuarioEsculapio: string | null;
  servidorEsculapio: string | null;
  sedeId: string | null;
  deletedAt: Date | null;
  createdAt: Date;
};

/** Base de mentira que imita la regla única sin importar mayúsculas. */
function armar(filas: Fila[], opciones: { carreraAlCrear?: boolean } = {}) {
  const creadas: unknown[] = [];
  const prisma = {
    usuario: {
      findFirst: async ({ where }: { where: { usuarioEsculapio?: { equals: string }; OR?: unknown } }) => {
        if (where.OR) return null; // búsqueda por correo
        const buscado = where.usuarioEsculapio?.equals.toLowerCase();
        return filas.find((fila) => fila.usuarioEsculapio?.toLowerCase() === buscado) ?? null;
      },
      create: async ({ data }: { data: { usuarioEsculapio: string } }) => {
        creadas.push(data);
        if (opciones.carreraAlCrear) {
          filas.push({
            id: 'ganador',
            usuarioEsculapio: data.usuarioEsculapio,
            servidorEsculapio: 'Campbell',
            sedeId: null,
            deletedAt: null,
            createdAt: new Date(),
          });
          throw Object.assign(new Error('Unique constraint failed'), { code: 'P2002' });
        }
        const fila = {
          id: 'nuevo',
          usuarioEsculapio: data.usuarioEsculapio,
          servidorEsculapio: 'x',
          sedeId: null,
          deletedAt: null,
          createdAt: new Date(),
        };
        filas.push(fila);
        return fila;
      },
      update: async ({ where, data }: { where: { id: string }; data: Partial<Fila> }) =>
        Object.assign(
          filas.find((fila) => fila.id === where.id)!,
          data,
        ),
    },
    tipoPersonal: { findFirst: async () => ({ id: 't1' }) },
  };
  const servicio = new AuthService(prisma as never, {} as never, {} as never, {} as never, {} as never);
  const entrar = (usuario: string, servidor = 'Campbell') =>
    (servicio as unknown as { buscarOCrearEsculapio: (e: unknown) => Promise<Fila> }).buscarOCrearEsculapio({
      usuario,
      servidor,
      nombre: usuario,
      sedeId: null,
    });
  return { entrar, creadas, filas };
}

const base: Fila = {
  id: 'u1',
  usuarioEsculapio: 'victor.yepes',
  servidorEsculapio: 'Campbell',
  sedeId: null,
  deletedAt: null,
  createdAt: new Date(),
};

describe('un usuario de Esculapio existe una sola vez', () => {
  it('«Victor.Yepes» carga el registro de «victor.yepes» y no crea otro', async () => {
    const { entrar, creadas } = armar([{ ...base }]);
    const usuario = await entrar(' Victor.Yepes ');
    expect(usuario.id).toBe('u1');
    expect(creadas).toHaveLength(0);
  });

  it('el mismo usuario en otro servidor sigue siendo el mismo registro', async () => {
    const { entrar, creadas, filas } = armar([{ ...base }]);
    const usuario = await entrar('victor.yepes', 'Servidor de prueba');
    expect(usuario.id).toBe('u1');
    expect(creadas).toHaveLength(0);
    expect(filas).toHaveLength(1);
    expect(filas[0]!.servidorEsculapio).toBe('Servidor de prueba');
  });

  it('un usuario nuevo sí se crea', async () => {
    const { entrar, creadas } = armar([{ ...base }]);
    await entrar('otra.persona');
    expect(creadas).toHaveLength(1);
  });

  it('un usuario desactivado no se vuelve a crear: se avisa', async () => {
    const { entrar, creadas } = armar([{ ...base, deletedAt: new Date() }]);
    await expect(entrar('VICTOR.YEPES')).rejects.toBeInstanceOf(ForbiddenException);
    expect(creadas).toHaveLength(0);
  });

  it('dos ingresos a la vez: la base rechaza el segundo y se usa el que ya quedó', async () => {
    const { entrar } = armar([], { carreraAlCrear: true });
    const usuario = await entrar('nuevo.usuario');
    expect(usuario.id).toBe('ganador');
  });
});
