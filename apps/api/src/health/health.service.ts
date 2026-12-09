import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

export type Chequeo = 'ok' | 'error';

@Injectable()
export class HealthService {
  constructor(private readonly prisma: PrismaService) {}

  vivo(): { estado: 'ok'; commit: string; construidoEn: string } {
    return {
      estado: 'ok',
      // El Dockerfile fija BUILD_COMMIT=local si no recibe argumento: por eso Railway va primero y se usa ||.
      commit: (process.env.RAILWAY_GIT_COMMIT_SHA || process.env.BUILD_COMMIT || 'local').slice(0, 12),
      construidoEn: process.env.BUILD_TIME ?? 'desconocido',
    };
  }

  async listo(): Promise<{ estado: 'ok' | 'no_disponible'; chequeos: { baseDatos: Chequeo } }> {
    if (!process.env.DATABASE_URL) {
      return { estado: 'no_disponible', chequeos: { baseDatos: 'error' } };
    }
    try {
      await this.prisma.ping();
      return { estado: 'ok', chequeos: { baseDatos: 'ok' } };
    } catch {
      return { estado: 'no_disponible', chequeos: { baseDatos: 'error' } };
    }
  }
}
