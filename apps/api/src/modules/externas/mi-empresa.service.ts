import { ForbiddenException, HttpException, HttpStatus, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { AuthService } from '../auth/auth.service';
import { liberarCasosDe } from '../auth/liberar-casos';
import { ExternasService, type ModoAcceso, nivelesValidos } from './externas.service';

export type RolEmpresa = 'SOLICITANTE' | 'TECNICO';
export const ROLES_DE_EMPRESA: readonly RolEmpresa[] = ['SOLICITANTE', 'TECNICO'];

/** Quien administra: su id y la empresa externa a la que pertenece. */
export type AdministradorEmpresa = { id: string; sedeId: string | null; externa?: boolean };

function malPedido(message: string): HttpException {
  return new HttpException({ code: 'validation_error', message }, HttpStatus.BAD_REQUEST);
}

/**
 * Lo que puede hacer el administrador de una empresa externa con las personas de SU empresa:
 * crearlas, darles acceso, cambiarles entre solicitante y técnico y desactivarlas.
 * Nunca toca a otros administradores, a sí mismo ni a personas de otra empresa.
 */
@Injectable()
export class MiEmpresaService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly externas: ExternasService,
    private readonly auth: AuthService,
  ) {}

  /** La empresa del administrador; si no es de una empresa externa no hay nada que administrar. */
  private async empresaDe(actor: AdministradorEmpresa): Promise<{ id: string; nombre: string }> {
    if (!actor.externa || !actor.sedeId) {
      throw new ForbiddenException({ code: 'forbidden', message: 'No tienes permiso para esta acción.' });
    }
    const empresa = await this.prisma.sede.findFirst({
      where: { id: actor.sedeId, esExterna: true, deletedAt: null },
      select: { id: true, nombre: true },
    });
    if (!empresa) throw new NotFoundException({ code: 'not_found', message: 'No se encontró tu empresa.' });
    return empresa;
  }

  async resumen(actor: AdministradorEmpresa) {
    const empresa = await this.empresaDe(actor);
    return { empresa, personas: await this.externas.listarCuentas(empresa.id) };
  }

  async crear(
    actor: AdministradorEmpresa,
    entrada: {
      nombres: string;
      apellidos: string;
      correo?: string;
      usuario?: string;
      rol: string;
      niveles?: string[];
      modo: ModoAcceso;
    },
  ) {
    const empresa = await this.empresaDe(actor);
    const rol = this.rolPermitido(entrada.rol);
    const niveles = this.nivelesDe(rol, entrada.niveles);
    return this.externas.crearCuenta({
      empresaId: empresa.id,
      nombres: entrada.nombres,
      apellidos: entrada.apellidos,
      correo: entrada.correo,
      usuario: entrada.usuario,
      modo: entrada.modo,
      rol,
      niveles,
    });
  }

  async cambiar(
    actor: AdministradorEmpresa,
    personaId: string,
    cambios: { rol?: string; niveles?: string[]; activo?: boolean },
  ) {
    const empresa = await this.empresaDe(actor);
    const persona = await this.personaPropia(actor, empresa.id, personaId);
    const rol = cambios.rol === undefined ? undefined : this.rolPermitido(cambios.rol);
    const rolFinal: RolEmpresa = rol ?? (persona.rol as RolEmpresa);
    // Quien pasa a técnico empieza con los tres niveles; si se envían niveles, se respetan.
    const niveles =
      rolFinal === 'TECNICO' && (cambios.niveles !== undefined || persona.rol !== 'TECNICO')
        ? this.nivelesDe('TECNICO', cambios.niveles)
        : null;
    if (niveles) {
      await this.prisma.$transaction([
        this.prisma.usuarioNivelAtencion.deleteMany({ where: { usuarioId: personaId } }),
        this.prisma.usuarioNivelAtencion.createMany({
          data: niveles.map((nivel) => ({ usuarioId: personaId, nivel })),
        }),
      ]);
    }
    if (rolFinal !== 'TECNICO' && persona.rol === 'TECNICO') {
      await this.prisma.usuarioNivelAtencion.deleteMany({ where: { usuarioId: personaId } });
    }
    if (cambios.activo === false) await this.prisma.sesion.deleteMany({ where: { usuarioId: personaId } });
    const actualizada = await this.prisma.usuario.update({
      where: { id: personaId },
      data: {
        rol,
        rolAsignadoEn: rol ? new Date() : undefined,
        activo: cambios.activo,
      },
      select: { id: true, nombre: true, rol: true, activo: true },
    });
    await this.prisma.historial.create({
      data: {
        usuarioId: actor.id,
        tipo: 'usuario',
        datosPrevios: { rol: persona.rol, activo: persona.activo },
        datosNuevos: { usuarioId: personaId, empresa: empresa.nombre, ...cambios },
      },
    });
    const dejaDeAtender =
      persona.rol === 'TECNICO' && (cambios.activo === false || (rol !== undefined && rol !== 'TECNICO'));
    if (dejaDeAtender) {
      await liberarCasosDe(
        this.prisma,
        this.auth.alLiberarCasos,
        { id: personaId, nombre: actualizada.nombre, sedeId: empresa.id },
        actor.id,
      );
    }
    return actualizada;
  }

  /** Aprueba o rechaza a quien entró por primera vez con Google. */
  async aprobar(actor: AdministradorEmpresa, personaId: string, estado: 'APROBADO' | 'RECHAZADO') {
    const empresa = await this.empresaDe(actor);
    await this.personaPropia(actor, empresa.id, personaId);
    return this.auth.cambiarAprobacion(personaId, estado, actor.id);
  }

  /** Enlace nuevo o clave temporal para una persona de la empresa. */
  async accesoNuevo(actor: AdministradorEmpresa, personaId: string, modo: ModoAcceso) {
    const empresa = await this.empresaDe(actor);
    await this.personaPropia(actor, empresa.id, personaId);
    return this.externas.accesoNuevo(personaId, modo);
  }

  private rolPermitido(rol: string): RolEmpresa {
    if (!(ROLES_DE_EMPRESA as readonly string[]).includes(rol)) {
      throw malPedido('Elige si la persona es solicitante o técnico.');
    }
    return rol as RolEmpresa;
  }

  private nivelesDe(rol: RolEmpresa, niveles?: string[]): ('N1' | 'N2' | 'N3')[] {
    if (rol !== 'TECNICO') return [];
    const validos = nivelesValidos(niveles);
    if (validos.length === 0) throw malPedido('Elige al menos un nivel de atención.');
    return validos;
  }

  /** La persona debe ser de esta empresa, no ser administradora y no ser quien pide el cambio. */
  private async personaPropia(actor: AdministradorEmpresa, empresaId: string, personaId: string) {
    const persona = await this.prisma.usuario.findFirst({
      where: { id: personaId, externa: true, sedeId: empresaId, deletedAt: null },
      select: { id: true, rol: true, activo: true, niveles: { select: { nivel: true } } },
    });
    if (!persona) throw new NotFoundException({ code: 'not_found', message: 'No se encontró a la persona.' });
    if (persona.id === actor.id) {
      throw new ForbiddenException({ code: 'forbidden', message: 'No puedes cambiar tu propia cuenta.' });
    }
    if (persona.rol === 'ADMINISTRADOR') {
      throw new ForbiddenException({
        code: 'forbidden',
        message: 'Solo el grupo puede cambiar a un administrador.',
      });
    }
    return persona;
  }
}
