import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { configuracionReposo, estaInactivo } from './reposo';

type Accion = () => Promise<void>;

/**
 * Lleva la cuenta de la última actividad. Pasado el plazo sin uso pide a cada pieza que
 * suelte sus conexiones (cola, base de datos) para que el host pueda dormir el servicio.
 * Con la siguiente petición todo se reanuda solo.
 */
@Injectable()
export class ReposoService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ReposoService.name);
  private readonly config = configuracionReposo();
  private ultimaActividad = Date.now();
  private dormido = false;
  private reloj: NodeJS.Timeout | null = null;
  private readonly alDormir: Accion[] = [];
  private readonly alDespertar: Accion[] = [];

  constructor(private readonly prisma: PrismaService) {}

  get activo(): boolean {
    return this.config.activo;
  }

  estaDormido(): boolean {
    return this.dormido;
  }

  antesDeDormir(accion: Accion): void {
    this.alDormir.push(accion);
  }

  alDespertarHacer(accion: Accion): void {
    this.alDespertar.push(accion);
  }

  onModuleInit(): void {
    if (!this.config.activo) {
      return;
    }
    this.logger.log(`Modo reposo activo: se libera la base tras ${this.config.minutos} min sin uso.`);
    this.reloj = setInterval(() => {
      void this.revisar();
    }, 15_000);
    this.reloj.unref?.();
  }

  onModuleDestroy(): void {
    if (this.reloj) {
      clearInterval(this.reloj);
    }
  }

  registrarActividad(): void {
    if (!this.config.activo) {
      return;
    }
    this.ultimaActividad = Date.now();
    if (this.dormido) {
      void this.despertar();
    }
  }

  async revisar(ahora = Date.now()): Promise<void> {
    if (!this.config.activo || this.dormido || !estaInactivo(this.ultimaActividad, ahora, this.config.minutos)) {
      return;
    }
    await this.dormir();
  }

  private async dormir(): Promise<void> {
    this.dormido = true;
    this.logger.log('Sin actividad: se detienen la cola y las conexiones a la base.');
    for (const accion of this.alDormir) {
      await accion().catch((error: unknown) => this.avisar('detener', error));
    }
    if (!this.dormido) {
      return; // llegó una petición mientras se apagaba todo
    }
    await this.prisma.$disconnect().catch((error: unknown) => this.avisar('cerrar la base', error));
  }

  private async despertar(): Promise<void> {
    this.dormido = false;
    this.logger.log('Actividad nueva: se reanudan la cola y las conexiones.');
    for (const accion of this.alDespertar) {
      await accion().catch((error: unknown) => this.avisar('reanudar', error));
    }
  }

  private avisar(tarea: string, error: unknown): void {
    const detalle = error instanceof Error ? error.message : 'sin detalle';
    this.logger.warn(`No se pudo ${tarea}. ${detalle}`);
  }
}
