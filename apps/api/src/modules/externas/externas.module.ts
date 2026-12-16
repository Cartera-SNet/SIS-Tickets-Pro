import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { AccesoExternoService } from './acceso-externo.service';
import { AccesoExternoController, ExternasController, MiEmpresaController } from './externas.controller';
import { ExternasService } from './externas.service';
import { MiEmpresaService } from './mi-empresa.service';

@Module({
  imports: [AuthModule],
  controllers: [ExternasController, MiEmpresaController, AccesoExternoController],
  providers: [ExternasService, MiEmpresaService, AccesoExternoService],
})
export class ExternasModule {}
