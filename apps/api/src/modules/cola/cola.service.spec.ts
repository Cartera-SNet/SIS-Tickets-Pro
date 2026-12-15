import { HttpException } from '@nestjs/common';
import type { WhatsAppProvider } from '../../adapters/contratos';
import type { PrismaService } from '../../prisma/prisma.service';
import { ReposoService } from '../reposo/reposo.service';
import { ColaService } from './cola.service';

jest.mock('pg-boss', () => {
  class MockBoss {
    static instancias: MockBoss[] = [];
    static falla = false;
    start = jest.fn(async () => {
      if (MockBoss.falla) {
        throw new Error('sin conexión');
      }
    });
    stop = jest.fn().mockResolvedValue(undefined);
    createQueue = jest.fn().mockResolvedValue(undefined);
    work = jest.fn().mockResolvedValue('id');
    send = jest.fn().mockResolvedValue('id');
    on = jest.fn();
    constructor() {
      MockBoss.instancias.push(this);
    }
  }
  return { __esModule: true, default: MockBoss };
});

import PgBoss from 'pg-boss';

type Falso = {
  start: jest.Mock;
  stop: jest.Mock;
  work: jest.Mock;
  send: jest.Mock;
  on: jest.Mock;
};
const Mock = PgBoss as unknown as { instancias: Falso[]; falla: boolean };

function crear() {
  process.env.DATABASE_URL = 'postgresql://x:y@localhost:5432/z';
  process.env.MODO_REPOSO = 'true';
  const prisma = { $disconnect: jest.fn().mockResolvedValue(undefined) };
  const reposo = new ReposoService(prisma as unknown as PrismaService);
  const cola = new ColaService(prisma as unknown as PrismaService, {} as WhatsAppProvider, reposo);
  return { cola, reposo };
}

describe('ColaService con modo reposo', () => {
  beforeEach(() => {
    Mock.instancias.length = 0;
    Mock.falla = false;
  });
  afterEach(() => {
    delete process.env.DATABASE_URL;
    delete process.env.MODO_REPOSO;
  });

  it('arranca una sola cola con sus cuatro trabajadores y escucha los errores', async () => {
    const { cola } = crear();
    await cola.onModuleInit();
    expect(Mock.instancias.length).toBe(1);
    expect(Mock.instancias[0].work).toHaveBeenCalledTimes(4);
    expect(Mock.instancias[0].on).toHaveBeenCalledWith('error', expect.any(Function));
  });

  it('en reposo se detiene y, al encolar, vuelve a levantarse sola', async () => {
    const { cola, reposo } = crear();
    await cola.onModuleInit();
    await reposo.revisar(Date.now() + 10 * 60_000);
    expect(Mock.instancias[0].stop).toHaveBeenCalledTimes(1);

    await cola.encolar('whatsapp', { destino: '1', texto: 'hola' });
    expect(Mock.instancias.length).toBe(2);
    expect(Mock.instancias[1].send).toHaveBeenCalledTimes(1);
  });

  it('despertar y dormir seguidos no dejan colas duplicadas', async () => {
    const { cola, reposo } = crear();
    await cola.onModuleInit();
    await reposo.revisar(Date.now() + 10 * 60_000);
    reposo.registrarActividad();
    reposo.registrarActividad();
    await cola.encolar('correo', { destino: 'a@b.c', texto: 't' });
    const sinDetener = Mock.instancias.filter((boss) => boss.stop.mock.calls.length === 0);
    expect(sinDetener).toHaveLength(1);
  });

  it('si la cola no puede arrancar, encolar responde 503', async () => {
    Mock.falla = true;
    const { cola } = crear();
    await cola.onModuleInit();
    await expect(cola.encolar('whatsapp', {})).rejects.toBeInstanceOf(HttpException);
  });

  it('al cerrar la app detiene la cola', async () => {
    const { cola } = crear();
    await cola.onModuleInit();
    await cola.onModuleDestroy();
    expect(Mock.instancias[0].stop).toHaveBeenCalledTimes(1);
  });
});
