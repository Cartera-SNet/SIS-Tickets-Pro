import { TiempoRealGateway } from './tiempo-real.gateway';

const TICKET = '33333333-3333-4333-8333-333333333333';

function montar(usuario: object | null, ticket: object | null) {
  const auth = { resolver: jest.fn(async () => usuario), alSalir: undefined as ((h: string) => void) | undefined };
  const prisma = { ticket: { findFirst: jest.fn(async () => ticket) } };
  const gateway = new TiempoRealGateway(auth as never, prisma as never);
  const cliente = {
    data: { usuarioId: 'u' },
    handshake: { headers: { cookie: 'sis_sesion=abc' } },
    rooms: new Set<string>(),
    join: jest.fn(),
    emit: jest.fn(),
    to: jest.fn(() => ({ emit: jest.fn() })),
    disconnect: jest.fn(),
  };
  return { auth, prisma, gateway, cliente };
}

const solicitante = {
  id: 'u',
  rol: 'SOLICITANTE',
  sedeId: 's',
  niveles: [],
  externa: false,
  estadoAprobacion: 'APROBADO',
  debeCambiarClave: false,
};

describe('tiempo real', () => {
  it('no une a un ticket que la persona no puede ver', async () => {
    const { gateway, cliente, prisma } = montar(solicitante, null);
    await gateway.unirse(cliente as never, TICKET);
    expect(prisma.ticket.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: TICKET, deletedAt: null, solicitanteId: 'u' } }),
    );
    expect(cliente.join).not.toHaveBeenCalled();
  });

  it('une a un ticket propio', async () => {
    const { gateway, cliente } = montar(solicitante, { id: TICKET });
    await gateway.unirse(cliente as never, TICKET);
    expect(cliente.join).toHaveBeenCalled();
  });

  it('corta la conexión si la sesión ya no existe', async () => {
    const { gateway, cliente } = montar(null, { id: TICKET });
    await gateway.unirse(cliente as never, TICKET);
    expect(cliente.disconnect).toHaveBeenCalled();
    expect(cliente.join).not.toHaveBeenCalled();
  });

  it('no avisa que alguien escribe en un ticket al que no entró', () => {
    const { gateway, cliente } = montar(solicitante, null);
    gateway.escribiendo(cliente as never, TICKET);
    expect(cliente.to).not.toHaveBeenCalled();
  });
});
