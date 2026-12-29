import { HttpException, HttpStatus, Inject, Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import PgBoss from 'pg-boss';
import type { WhatsAppProvider } from '../../adapters/contratos';
import { WHATSAPP } from '../../adapters/adaptadores.module';
import { registrar } from '../../common/log/registro';
import { PrismaService } from '../../prisma/prisma.service';
import { POLITICA_REINTENTO } from '../auth/reglas-acceso';
import { ReposoService } from '../reposo/reposo.service';
import { configCorreo, enviarCorreoReal } from './correo';

export const COLAS = ['whatsapp', 'correo', 'recordatorios', 'ordenes'] as const;
export type NombreCola = (typeof COLAS)[number];

@Injectable()
export class ColaService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ColaService.name);
  private boss: PgBoss | null = null;

  /** Arranques y paradas se encadenan para que nunca se pisen entre sí. */
  private operacion: Promise<void> = Promise.resolve();

  constructor(
    private readonly prisma: PrismaService,
    @Inject(WHATSAPP) private readonly whatsapp: WhatsAppProvider,
    private readonly reposo: ReposoService,
  ) {}

  async onModuleInit(): Promise<void> {
    // En modo reposo la cola se apaga tras un rato sin uso y vuelve con la siguiente petición.
    this.reposo.antesDeDormir(() => this.encadenar(() => this.detener()));
    this.reposo.alDespertarHacer(() => this.encadenar(() => this.iniciar()));
    await this.encadenar(() => this.iniciar());
  }

  async onModuleDestroy(): Promise<void> {
    await this.encadenar(() => this.detener());
  }

  private encadenar(accion: () => Promise<void>): Promise<void> {
    const siguiente = this.operacion.then(accion, accion);
    this.operacion = siguiente.catch(() => undefined);
    return siguiente;
  }

  private async iniciar(): Promise<void> {
    if (this.boss || !process.env.DATABASE_URL) {
      return;
    }
    try {
      const boss = new PgBoss(process.env.DATABASE_URL);
      // Sin este oyente, un corte de conexión tumbaría todo el proceso.
      boss.on('error', (error: Error) => this.logger.warn(`Aviso de la cola. ${error.message}`));
      await boss.start();
      for (const nombre of COLAS) {
        await boss.createQueue(nombre);
        await boss.work(nombre, async (trabajos: { data: object }[]) => {
          for (const trabajo of trabajos) {
            await this.procesar(nombre, trabajo.data);
          }
        });
      }
      this.boss = boss;
    } catch (error) {
      const detalle = error instanceof Error ? error.message : 'sin conexión';
      this.logger.warn(`La cola no arrancó. ${detalle}`);
    }
  }

  private async detener(): Promise<void> {
    const boss = this.boss;
    this.boss = null;
    if (!boss) {
      return;
    }
    try {
      await boss.stop({ graceful: true, timeout: 10_000 });
    } catch (error) {
      const detalle = error instanceof Error ? error.message : 'sin detalle';
      this.logger.warn(`La cola no se detuvo limpiamente. ${detalle}`);
    }
  }

  /** Devuelve la cola lista; si estaba apagada por reposo (o falló al arrancar) la vuelve a levantar. */
  private async disponible(): Promise<PgBoss> {
    await this.operacion;
    if (!this.boss) {
      await this.encadenar(() => this.iniciar());
    }
    if (!this.boss) {
      throw new HttpException(
        { code: 'internal_error', message: 'La cola de trabajos no está disponible.' },
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }
    return this.boss;
  }

  async encolar(nombre: NombreCola, datos: object, opciones: object = POLITICA_REINTENTO): Promise<void> {
    const boss = await this.disponible();
    await boss.send(nombre, datos, opciones);
  }

  async fallidos(): Promise<{ id: string; nombre: string; reintentos: number; fecha: Date }[]> {
    await this.disponible();
    const filas = await this.prisma.$queryRaw<
      { id: string; name: string; retry_count: number; created_on: Date }[]
    >`SELECT id::text, name, retry_count, created_on FROM pgboss.job WHERE state = 'failed' ORDER BY created_on DESC LIMIT 50`;
    return filas.map((fila) => ({
      id: fila.id,
      nombre: fila.name,
      reintentos: fila.retry_count,
      fecha: fila.created_on,
    }));
  }

  private async procesar(nombre: NombreCola, datos: object): Promise<void> {
    const cuerpo = datos as {
      destino?: string;
      texto?: string;
      fallo?: boolean;
      asunto?: string;
      enlace?: string | null;
      entregaId?: string;
    };
    if (cuerpo.fallo) {
      throw new Error('Fallo de prueba de la cola.');
    }
    if (nombre === 'whatsapp' && cuerpo.destino && cuerpo.texto) {
      await this.whatsapp.enviarTexto(cuerpo.destino, cuerpo.texto);
    }
    if (nombre === 'correo' && cuerpo.destino && cuerpo.texto) {
      const config = configCorreo();
      if (!config) {
        await this.marcarEntrega(cuerpo.entregaId, 'FALLIDO', 'El correo no está configurado.');
        registrar('warn', 'Correo sin enviar: falta configurar SMTP o Resend.', { evento: 'correo_sin_configurar' });
        return;
      }
      try {
        await enviarCorreoReal(config, {
          para: cuerpo.destino,
          asunto: cuerpo.asunto || 'Aviso de SIS Tickets',
          cuerpo: cuerpo.texto,
          enlace: cuerpo.enlace,
        });
      } catch (error) {
        const detalle = error instanceof Error ? error.message : 'sin detalle';
        await this.marcarEntrega(cuerpo.entregaId, 'FALLIDO', detalle.slice(0, 300));
        registrar('warn', `No se pudo enviar el correo. ${detalle}`, { evento: 'correo_fallido' });
        throw error;
      }
      await this.marcarEntrega(cuerpo.entregaId, 'ENVIADO', null);
      registrar('info', 'Correo enviado.', { evento: 'correo_enviado', proveedor: config.tipo });
    }
  }

  private async marcarEntrega(id: string | undefined, estado: 'ENVIADO' | 'FALLIDO', detalle: string | null) {
    if (!id) return;
    await this.prisma.notificacionEntrega
      .updateMany({ where: { id }, data: { estado, detalle } })
      .catch(() => undefined);
  }
}
