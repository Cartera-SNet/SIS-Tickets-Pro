import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

export type Chequeo = 'ok' | 'error';

@Injectable()
export class HealthService {
  constructor(private readonly prisma: PrismaService) {}

  vivo(): { estado: 'ok'; commit: string; construidoEn: string } {
    return {
      estado: 'ok',
      commit: (process.env.BUILD_COMMIT ?? process.env.RAILWAY_GIT_COMMIT_SHA ?? 'local').slice(0, 12),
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
