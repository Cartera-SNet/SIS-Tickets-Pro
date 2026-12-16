import { AvisosService } from './avisos.service';

type Fila = { id: string; usuarioId: string; evento: string; titulo: string; cuerpo: string; leida: boolean };

function armar(filas: Fila[]) {
  let contador = 0;
  const emitidos: string[] = [];
  const prisma = {
    configuracion: { findUnique: async () => null },
    usuario: {
      findMany: async () => [{ id: 'u1', celular: null, celularVerificado: false, correoNotificaciones: null }],
    },
    notificacion: {
      findFirst: async (args: { where: { evento: unknown; lecturas?: unknown } }) => {
        if (args.where.lecturas) {
          return filas.find((fila) => !fila.leida && fila.evento.startsWith('msg:t1:')) ?? null;
        }
        return filas.find((fila) => fila.evento === args.where.evento) ?? null;
      },
      update: async (args: { where: { id: string }; data: Partial<Fila> }) => {
        Object.assign(
          filas.find((fila) => fila.id === args.where.id)!,
          args.data,
        );
      },
      create: async (args: { data: Omit<Fila, 'id' | 'leida'> }) => {
        const fila = { ...args.data, id: `n${++contador}`, leida: false };
        filas.push(fila);
        return fila;
      },
    },
    notificacionEntrega: { create: async () => undefined },
  };
  const tiempo = { estaConectado: () => false, emitir: (_u: string, evento: string) => emitidos.push(evento) };
  return { servicio: new AvisosService(prisma as never, {} as never, tiempo as never), filas, emitidos };
}

const MENSAJE = (id: string, texto: string) => ({
  evento: 'nuevo_mensaje',
  usuarios: ['u1'],
  titulo: 'Mensaje en MA-0001',
  cuerpo: texto,
  clave: () => `msg:t1:${id}`,
  agrupar: { prefijo: 'msg:t1:', titulo: 'Mensajes nuevos en MA-0001' },
});

describe('avisos de mensajes seguidos', () => {
  it('el primer mensaje crea un aviso y los siguientes lo actualizan mientras no se lea', async () => {
    const { servicio, filas, emitidos } = armar([]);
    await servicio.avisar(MENSAJE('m1', 'Hola'));
    await servicio.avisar(MENSAJE('m2', 'Sigue sin imprimir'));
    await servicio.avisar(MENSAJE('m3', 'Ya probé reiniciar'));
    expect(filas).toHaveLength(1);
    expect(filas[0]).toMatchObject({ titulo: 'Mensajes nuevos en MA-0001', cuerpo: 'Ya probé reiniciar' });
    expect(emitidos).toHaveLength(1);
  });

  it('si ya lo leyó, el siguiente mensaje crea un aviso nuevo', async () => {
    const { servicio, filas } = armar([
      { id: 'n0', usuarioId: 'u1', evento: 'msg:t1:m0', titulo: 'x', cuerpo: 'x', leida: true },
    ]);
    await servicio.avisar(MENSAJE('m1', 'Otra vez'));
    expect(filas).toHaveLength(2);
    expect(filas[1]).toMatchObject({ titulo: 'Mensaje en MA-0001', cuerpo: 'Otra vez' });
  });
});
