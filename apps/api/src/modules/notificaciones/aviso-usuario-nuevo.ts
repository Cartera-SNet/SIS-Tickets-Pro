import { Injectable, OnModuleInit } from '@nestjs/common';
import { registrar, describirError } from '../../common/log/registro';
import { PrismaService } from '../../prisma/prisma.service';
import type { EmpresaCod } from '../auth/alcance-empresa';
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
    this.auth.alLiberarCasos = (datos) => {
      const dia = new Date().toISOString().slice(0, 10);
      // Cada administrador se entera solo de los casos que maneja.
      const avisar = async () => {
        const porAdmin = new Map<string, string[]>();
        const casos = datos.casos ?? datos.numeros.map((numero) => ({ numero, empresa: null }));
        for (const caso of casos) {
          for (const admin of await this.avisos.idsAdministradores([], datos.sedeId, caso.empresa)) {
            porAdmin.set(admin, [...(porAdmin.get(admin) ?? []), caso.numero]);
          }
        }
        for (const [admin, numeros] of porAdmin) {
          const lista = numeros.slice(0, 5).join(', ') + (numeros.length > 5 ? '…' : '');
          await this.avisos.avisar({
            evento: 'casos_liberados',
            usuarios: [admin],
            titulo: `${numeros.length} caso(s) sin técnico`,
            cuerpo: `${datos.persona} ya no atiende. Quedaron sin asignar: ${lista}. Asígnalos a otro técnico.`,
            clave: (destino) => `casos_liberados:${datos.actorId}:${dia}:${numeros.length}:${destino}`,
            enlace: '/tickets/asignacion',
          });
        }
      };
      void avisar().catch((error) =>
          registrar('warn', 'No se pudo avisar a los administradores de los casos que quedaron sin técnico.', {
            evento: 'aviso_casos_liberados_fallo',
            causa: describirError(error).mensaje,
          }),
      );
    };
    this.auth.alPedirEnlaceExterno = (cuenta) => {
      const dia = new Date().toISOString().slice(0, 10);
      void this.avisarAdministradores(cuenta.sedeId, {
        evento: 'usuario_nuevo',
        titulo: 'Pidieron un enlace nuevo',
        cuerpo: `${cuenta.nombre}${cuenta.empresa ? ` (${cuenta.empresa})` : ''} no puede entrar. Genérale un enlace nuevo.`,
        clave: (destino) => `enlace_externo:${cuenta.id}:${dia}:${destino}`,
        enlaceGrupo: '/configuracion/empresas-externas',
        enlaceEmpresa: '/mi-empresa',
      }).catch((error) =>
        registrar('warn', 'No se pudo avisar a los administradores que una cuenta externa pidió ayuda.', {
          evento: 'aviso_enlace_externo_fallo',
          usuario: cuenta.id,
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
    empresa?: EmpresaCod;
    porAprobar?: boolean;
  }): Promise<void> {
    const sede = usuario.sedeId
      ? await this.prisma.sede.findUnique({ where: { id: usuario.sedeId }, select: { nombre: true } })
      : null;
    const quien = usuario.usuarioEsculapio ?? usuario.nombre;
    await this.avisarAdministradores(usuario.sedeId, {
      evento: 'usuario_nuevo',
      titulo: 'Nuevo usuario',
      cuerpo: `${quien}${sede ? ` (${sede.nombre})` : ''} entró por primera vez. ${usuario.porAprobar ? 'Revisa si puede entrar.' : 'Asígnale un rol.'}`,
      clave: (destino) => `usuario_nuevo:${usuario.id}:${destino}`,
      enlaceGrupo: '/configuracion/usuarios',
      enlaceEmpresa: '/mi-empresa',
      empresa: usuario.empresa,
    });
  }

  /**
   * Los administradores del grupo que manejan esa sede van a «Usuarios»; el administrador de la empresa de la persona va a «Mi empresa»
   * (no tiene acceso a Configuración).
   */
  private async avisarAdministradores(
    sedeId: string | null,
    datos: {
      evento: 'usuario_nuevo';
      titulo: string;
      cuerpo: string;
      clave: (destino: string) => string;
      enlaceGrupo: string;
      enlaceEmpresa: string;
      empresa?: EmpresaCod;
    },
  ): Promise<void> {
    const { enlaceGrupo, enlaceEmpresa, empresa, ...aviso } = datos;
    const delGrupo = await this.avisos.idsAdministradores([], null, empresa);
    await this.avisos.avisar({ ...aviso, usuarios: delGrupo, enlace: enlaceGrupo });
    if (sedeId) {
      const deLaEmpresa = await this.avisos.idsAdministradoresDeEmpresa(sedeId);
      if (deLaEmpresa.length > 0) {
        await this.avisos.avisar({ ...aviso, usuarios: deLaEmpresa, enlace: enlaceEmpresa });
      }
    }
  }
}
