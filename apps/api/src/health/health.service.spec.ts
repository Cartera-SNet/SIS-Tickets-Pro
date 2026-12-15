import { HealthService } from './health.service';

describe('HealthService', () => {
  const original = process.env.DATABASE_URL;

  afterEach(() => {
    if (original === undefined) {
      delete process.env.DATABASE_URL;
    } else {
      process.env.DATABASE_URL = original;
    }
  });

  it('el proceso responde ok sin consultar la base', async () => {
    const servicio = new HealthService({ ping: jest.fn() } as never);
    expect(servicio.vivo()).toMatchObject({ estado: 'ok' });
    expect(servicio.vivo().commit).toBeTruthy();
  });

  it('el commit de Railway tiene prioridad sobre el valor fijado en la imagen', () => {
    const anteriores = [process.env.RAILWAY_GIT_COMMIT_SHA, process.env.BUILD_COMMIT];
    process.env.BUILD_COMMIT = 'local';
    process.env.RAILWAY_GIT_COMMIT_SHA = 'abcdef0123456789';
    try {
      const servicio = new HealthService({ ping: jest.fn() } as never);
      expect(servicio.vivo().commit).toBe('abcdef012345');
    } finally {
      for (const [clave, valor] of [['RAILWAY_GIT_COMMIT_SHA', anteriores[0]], ['BUILD_COMMIT', anteriores[1]]] as const) {
        if (valor === undefined) {
          delete process.env[clave];
        } else {
          process.env[clave] = valor;
        }
      }
    }
  });

  it('ready falla sin filtrar el error de la base', async () => {
    process.env.DATABASE_URL = 'postgresql://local/db';
    const servicio = new HealthService({
      ping: jest.fn().mockRejectedValue(new Error('password=secreto connection refused')),
    } as never);
    await expect(servicio.listo()).resolves.toEqual({
      estado: 'no_disponible',
      chequeos: { baseDatos: 'error' },
    });
  });

  it('ready queda no disponible si no hay DATABASE_URL', async () => {
    delete process.env.DATABASE_URL;
    const ping = jest.fn();
    const servicio = new HealthService({ ping } as never);
    await expect(servicio.listo()).resolves.toEqual({
      estado: 'no_disponible',
      chequeos: { baseDatos: 'error' },
    });
    expect(ping).not.toHaveBeenCalled();
  });
});
