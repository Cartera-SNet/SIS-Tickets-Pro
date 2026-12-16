import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { describirError, registrar } from '../../common/log/registro';
import { inicioDelDia } from '../../config/zona-horaria';
import { PreventivoService } from '../preventivo/preventivo.service';
import { ReposoService } from '../reposo/reposo.service';
import { TicketsService } from '../tickets/tickets.service';

const CADA_MINUTOS = 10;
/** Un rato después de arrancar (o de despertar) para ponerse al día sin frenar el inicio. */
const ESPERA_INICIAL_MS = 60_000;

/**
 * Las revisiones que antes solo corrían si alguien las pulsaba a mano: avisos de casos por vencer, cierre de casos
 * sin confirmación, casos que siguen sin técnico, órdenes preventivas vencidas y creación de las órdenes que tocan.
 * Todas son repetibles: correrlas dos veces no duplica avisos ni órdenes.
 */
@Injectable()
export class TareasProgramadasService implements OnModuleInit, OnModuleDestroy {
  private reloj?: NodeJS.Timeout;
  private inicio?: NodeJS.Timeout;
  private corriendo = false;
  private ordenesDelDia: string | null = null;

  constructor(
    private readonly tickets: TicketsService,
    private readonly preventivo: PreventivoService,
    private readonly reposo: ReposoService,
  ) {}

  onModuleInit(): void {
    this.inicio = setTimeout(() => void this.ciclo(), ESPERA_INICIAL_MS);
    this.reloj = setInterval(() => void this.ciclo(), CADA_MINUTOS * 60_000);
    this.inicio.unref?.();
    this.reloj.unref?.();
    // Si la app descansaba, al despertar se ponen al día.
    this.reposo.alDespertarHacer(async () => {
      await this.ciclo();
    });
  }

  onModuleDestroy(): void {
    if (this.reloj) clearInterval(this.reloj);
    if (this.inicio) clearTimeout(this.inicio);
  }

  /** Una pasada de todas las revisiones. Nunca lanza error: si una falla, las demás siguen y queda en el log. */
  async ciclo(ahora: Date = new Date()): Promise<void> {
    // Mientras la app descansa no se toca la base (al despertar se ejecuta de nuevo).
    if (this.corriendo || this.reposo.estaDormido()) return;
    this.corriendo = true;
    try {
      await this.paso('plazos', async () => {
        const resultado = await this.tickets.revisarPlazos();
        if (resultado.avisos > 0 || resultado.reabiertos > 0) {
          registrar('info', 'Revisión de plazos: hubo cambios.', { evento: 'tarea_plazos', ...resultado });
        }
      });
      await this.paso('ordenes_vencidas', async () => {
        const { vencidas } = await this.preventivo.vencer(ahora);
        if (vencidas > 0) registrar('info', 'Órdenes preventivas vencidas.', { evento: 'tarea_vencidas', vencidas });
      });
      // Crear las órdenes de la semana basta una vez al día (en hora de Colombia).
      const dia = inicioDelDia(ahora).toISOString();
      if (this.ordenesDelDia !== dia) {
        await this.paso('ordenes_nuevas', async () => {
          const { creadas } = await this.preventivo.generar(ahora);
          this.ordenesDelDia = dia;
          if (creadas.length > 0) {
            registrar('info', 'Órdenes preventivas creadas.', { evento: 'tarea_ordenes', cantidad: creadas.length });
          }
        });
      }
    } finally {
      this.corriendo = false;
    }
  }

  private async paso(nombre: string, accion: () => Promise<void>): Promise<void> {
    try {
      await accion();
    } catch (error) {
      registrar('error', 'Falló una revisión programada; se vuelve a intentar en unos minutos.', {
        evento: 'tarea_fallo',
        tarea: nombre,
        causa: describirError(error).mensaje,
      });
    }
  }
}
