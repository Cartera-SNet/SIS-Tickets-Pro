import { CanActivate, ExecutionContext, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import type { Request } from 'express';
import { leerCookie } from './cripto';
import { AuthService } from './auth.service';

@Injectable()
export class SesionGuard implements CanActivate {
  constructor(private readonly auth: AuthService) {}

  async canActivate(contexto: ExecutionContext): Promise<boolean> {
    const peticion = contexto.switchToHttp().getRequest<Request>();
    const usuario = await this.auth.resolver(leerCookie(peticion.header('cookie'), 'sis_sesion'));
    if (!usuario) {
      throw new UnauthorizedException({ code: 'unauthenticated', message: 'Debes iniciar sesión.' });
    }
    // Con clave temporal, lo único permitido es crear la clave nueva.
    if (usuario.debeCambiarClave && !peticion.path.endsWith('/auth/externa/cambiar-clave')) {
      throw new ForbiddenException({ code: 'forbidden', message: 'Primero crea tu clave nueva.' });
    }
    peticion.usuario = usuario;
    return true;
  }
}
