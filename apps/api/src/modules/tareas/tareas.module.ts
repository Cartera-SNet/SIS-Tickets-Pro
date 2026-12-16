import { Module } from '@nestjs/common';
import { PreventivoModule } from '../preventivo/preventivo.module';
import { TicketsModule } from '../tickets/tickets.module';
import { TareasProgramadasService } from './tareas.service';

@Module({
  imports: [TicketsModule, PreventivoModule],
  providers: [TareasProgramadasService],
})
export class TareasModule {}
