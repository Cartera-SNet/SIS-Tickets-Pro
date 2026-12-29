import { Module, forwardRef } from '@nestjs/common';
import { ENTORNO } from '../../config/entorno.token';
import { leerEntorno } from '../../config/entorno';
import { ColaModule } from '../cola/cola.module';
import { AccesosEsculapioService } from './accesos-esculapio.service';
import { AuthController } from './auth.controller';
import { DominiosController } from './dominios.controller';
import { DominiosService } from './dominios.service';
import { AuthService } from './auth.service';
import { PermisoGuard } from './permiso.guard';
import { PersonasService } from './personas.service';
import { SesionGuard } from './sesion.guard';
import { UsuariosController } from './usuarios.controller';

@Module({
  imports: [forwardRef(() => ColaModule)],
  controllers: [AuthController, UsuariosController, DominiosController],
  providers: [
    AuthService,
    DominiosService,
    AccesosEsculapioService,
    PersonasService,
    SesionGuard,
    PermisoGuard,
    { provide: ENTORNO, useFactory: () => leerEntorno() },
  ],
  exports: [AuthService, SesionGuard, PermisoGuard],
})
export class AuthModule {}
