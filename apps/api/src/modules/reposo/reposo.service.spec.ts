import { ReposoService } from './reposo.service';
import type { PrismaService } from '../../prisma/prisma.service';

function crear(minutos = '3') {
  process.env.MODO_REPOSO = 'true';
  process.env.REPOSO_MINUTOS = minutos;
  const prisma = { $disconnect: jest.fn().mockResolvedValue(undefined) };
  const servicio = new ReposoService(prisma as unknown as PrismaService);
  return { servicio, prisma };
}

describe('ReposoService', () => {
  afterEach(() => {
    delete process.env.MODO_REPOSO;
    delete process.env.REPOSO_MINUTOS;
    jest.useRealTimers();
  });

  it('no hace nada si el modo reposo está apagado', async () => {
    delete process.env.MODO_REPOSO;
    const prisma = { $disconnect: jest.fn() };
    const servicio = new ReposoService(prisma as unknown as PrismaService);
    const detener = jest.fn().mockResolvedValue(undefined);
    servicio.antesDeDormir(detener);
    await servicio.revisar(Date.now() + 24 * 3_600_000);
    expect(detener).not.toHaveBeenCalled();
    expect(prisma.$disconnect).not.toHaveBeenCalled();
    expect(servicio.estaDormido()).toBe(false);
  });

  it('no duerme antes del plazo', async () => {
    const { servicio, prisma } = crear('3');
    await servicio.revisar(Date.now() + 2 * 60_000);
    expect(servicio.estaDormido()).toBe(false);
    expect(prisma.$disconnect).not.toHaveBeenCalled();
  });

  it('pasado el plazo detiene las piezas y cierra la base', async () => {
    const { servicio, prisma } = crear('3');
    const detener = jest.fn().mockResolvedValue(undefined);
    servicio.antesDeDormir(detener);
    await servicio.revisar(Date.now() + 3 * 60_000 + 1);
    expect(servicio.estaDormido()).toBe(true);
    expect(detener).toHaveBeenCalledTimes(1);
    expect(prisma.$disconnect).toHaveBeenCalledTimes(1);
  });

  it('una petición despierta y reanuda lo que se había detenido', async () => {
    const { servicio } = crear('3');
    const reanudar = jest.fn().mockResolvedValue(undefined);
    servicio.alDespertarHacer(reanudar);
    await servicio.revisar(Date.now() + 4 * 60_000);
    expect(servicio.estaDormido()).toBe(true);
    servicio.registrarActividad();
    await Promise.resolve();
    expect(servicio.estaDormido()).toBe(false);
    expect(reanudar).toHaveBeenCalledTimes(1);
  });

  it('si llega una petición mientras se apaga, no cierra la base', async () => {
    const { servicio, prisma } = crear('3');
    let liberar!: () => void;
    servicio.antesDeDormir(
      () =>
        new Promise<void>((resolver) => {
          liberar = resolver;
        }),
    );
    const apagando = servicio.revisar(Date.now() + 4 * 60_000);
    servicio.registrarActividad(); // llega gente a mitad del apagado
    liberar();
    await apagando;
    expect(servicio.estaDormido()).toBe(false);
    expect(prisma.$disconnect).not.toHaveBeenCalled();
  });

  it('un fallo al detener una pieza no impide cerrar la base', async () => {
    const { servicio, prisma } = crear('3');
    servicio.antesDeDormir(() => Promise.reject(new Error('boom')));
    await servicio.revisar(Date.now() + 4 * 60_000);
    expect(prisma.$disconnect).toHaveBeenCalledTimes(1);
  });
});
