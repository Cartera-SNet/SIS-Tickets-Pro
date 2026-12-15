import { Injectable, OnModuleInit } from '@nestjs/common';
import { registrar, describirError } from '../../common/log/registro';
import { PrismaService } from '../../prisma/prisma.service';
import { AuthService } from '../auth/auth.service';
import { AvisosService } from './avisos.service';

/** Cuando alguien entra por primera vez, los administradores reciben un aviso para asignarle el rol. */
@Injectable()
export class AvisoUsuarioNuevo implements OnModuleInit {
  constructor(
    private readonly auth: AuthService,
    private readonly avisos: AvisosService,
    private readonly prisma: PrismaService,
  ) {}

  onModuleInit(): void {
    this.auth.alCrearUsuario = (usuario) => {
      void this.avisar(usuario).catch((error) =>
        registrar('warn', 'No se pudo avisar a los administradores que entró un usuario nuevo.', {
          evento: 'aviso_usuario_nuevo_fallo',
          usuario: usuario.id,
          causa: describirError(error).mensaje,
        }),
      );
    };
  }

  private async avisar(usuario: {
    id: string;
    nombre: string;
    usuarioEsculapio: string | null;
    sedeId: string | null;
  }): Promise<void> {
    const sede = usuario.sedeId
      ? await this.prisma.sede.findUnique({ where: { id: usuario.sedeId }, select: { nombre: true } })
      : null;
    const quien = usuario.usuarioEsculapio ?? usuario.nombre;
    await this.avisos.avisar({
      evento: 'usuario_nuevo',
      usuarios: await this.avisos.idsAdministradores(),
      titulo: 'Nuevo usuario',
      cuerpo: `${quien}${sede ? ` (${sede.nombre})` : ''} entró por primera vez. Asígnale un rol.`,
      clave: (destino) => `usuario_nuevo:${usuario.id}:${destino}`,
      enlace: '/configuracion/usuarios',
    });
  }
}
