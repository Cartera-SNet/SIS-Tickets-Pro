import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { AccesoExternoService } from './acceso-externo.service';
import { AccesoExternoController, ExternasController } from './externas.controller';
import { ExternasService } from './externas.service';

@Module({
  imports: [AuthModule],
  controllers: [ExternasController, AccesoExternoController],
  providers: [ExternasService, AccesoExternoService],
})
export class ExternasModule {}
