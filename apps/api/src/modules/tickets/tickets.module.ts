import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { ConfiguracionModule } from '../configuracion/configuracion.module';
import { NotificacionesModule } from '../notificaciones/notificaciones.module';
import { AsisTicketService } from './asis-ticket.service';
import { TicketsController } from './tickets.controller';
import { TicketsService } from './tickets.service';

@Module({
  imports: [AuthModule, NotificacionesModule, ConfiguracionModule],
  controllers: [TicketsController],
  providers: [TicketsService, AsisTicketService],
  exports: [TicketsService, AsisTicketService],
})
export class TicketsModule {}
