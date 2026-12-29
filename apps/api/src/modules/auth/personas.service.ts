import { ConflictException, ForbiddenException, HttpException, HttpStatus, Injectable, NotFoundException } from '@nestjs/common';
import { esNombrePersonaValido, nombreCompleto, normalizarNombre } from '@sis/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { AccesosEsculapioService } from './accesos-esculapio.service';
import { estaEnAlcance, type EmpresaCod } from './alcance-empresa';
import { dePersona } from './ambito';
import { TODOS_LOS_NIVELES } from './niveles-por-defecto';
import type { RolAcceso } from './reglas-acceso';

/** Quien administra personas: el super administrador a todas; los demás, solo a las de sus sedes. */
export type Administra = { id: string; superAdmin?: boolean; alcance?: EmpresaCod[] | null };

const malPedido = (message: string) =>
  new HttpException({ code: 'validation_error', message }, HttpStatus.BAD_REQUEST);
const prohibido = (message: string) => new ForbiddenException({ code: 'forbidden', message });

export const ROLES_VALIDOS: readonly RolAcceso[] = ['SOLICITANTE', 'TECNICO', 'ADMINISTRADOR'];
const USUARIO = /^[a-z0-9][a-z0-9._@-]{1,79}$/i;

/** Sedes a las que se limita quien administra; `null` = todas. Ante la duda, ninguna. */
export function limiteDe(actor: Administra): EmpresaCod[] | null {
  return actor.superAdmin ? null : (actor.alcance ?? []);
}

@Injectable()
export class PersonasService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly accesos: AccesosEsculapioService,
  ) {}

  /** Personas que se ven en «Usuarios»: todas, o los técnicos y solicitantes de sus sedes. */
  visibles(actor: Administra) {
    const limite = limiteDe(actor);
    return limite ? { ...dePersona(limite), rol: { not: 'ADMINISTRADOR' as const } } : {};
  }

  /** Revisa que se pueda cambiar a esa persona. */
  async exigirGestion(actor: Administra, id: string): Promise<void> {
    const persona = await this.prisma.usuario.findUnique({ where: { id }, select: { superAdmin: true } });
    if (persona?.superAdmin) throw prohibido('Las cuentas de super administrador no se cambian desde aquí.');
    const limite = limiteDe(actor);
    if (!limite) return;
    if (id === actor.id) throw prohibido('No puedes cambiar tu propia cuenta.');
    const suya = await this.prisma.usuario.count({ where: { AND: [{ id }, this.visibles(actor)] } });
    if (!suya) throw new NotFoundException({ code: 'not_found', message: 'No se encontró la persona.' });
  }

  exigirRol(actor: Administra, rol: unknown): void {
    if (rol === undefined) return;
    if (!ROLES_VALIDOS.includes(rol as RolAcceso)) throw malPedido('Elige un rol de la lista.');
    if (rol === 'ADMINISTRADOR' && limiteDe(actor)) {
      throw prohibido('Solo el super administrador puede nombrar administradores.');
    }
  }

  /** Deja lista a una persona de Esculapio antes de que entre por primera vez. */
  async crear(
    actor: Administra,
    entrada: {
      usuario: string;
      nombres: string;
      apellidos: string;
      rol: RolAcceso;
      niveles?: string[];
      empresas: unknown;
    },
  ) {
    const usuario = entrada.usuario.trim().toLowerCase();
    if (!USUARIO.test(usuario)) throw malPedido('Escribe el usuario de Esculapio, sin espacios.');
    if (!esNombrePersonaValido(entrada.nombres) || !esNombrePersonaValido(entrada.apellidos)) {
      throw malPedido('Escribe nombres y apellidos, solo con letras.');
    }
    this.exigirRol(actor, entrada.rol);
    const empresas = this.accesos.leerEmpresas(entrada.empresas);
    if (empresas.length === 0) throw malPedido('Elige al menos una empresa.');
    const limite = limiteDe(actor);
    if (limite && empresas.some((empresa) => !estaEnAlcance(limite, empresa))) {
      throw prohibido('Solo puedes asignar tus empresas.');
    }
    const conocidas = await this.prisma.catalogoEmpresaEsculapio.findMany({
      where: { OR: empresas },
      select: { servidor: true, cod: true, sedeId: true },
    });
    if (conocidas.length !== empresas.length) throw malPedido('Esa empresa no está en la lista.');
    const existe = await this.prisma.usuario.findFirst({
      where: { usuarioEsculapio: { equals: usuario, mode: 'insensitive' } },
      select: { id: true },
    });
    if (existe) {
      throw new ConflictException({
        code: 'conflict',
        message: limite
          ? 'Ese usuario ya existe. Si no lo ves en la lista, pide al super administrador que le asigne tu empresa.'
          : 'Ese usuario ya existe.',
      });
    }
    const tipo = await this.prisma.tipoPersonal.findFirst({
      where: { deletedAt: null, activo: true },
      orderBy: { nombre: 'asc' },
      select: { id: true },
    });
    if (!tipo) throw malPedido('No hay tipos de personal configurados.');
    const niveles =
      entrada.rol === 'TECNICO'
        ? entrada.niveles?.length
          ? TODOS_LOS_NIVELES.filter((nivel) => entrada.niveles!.includes(nivel))
          : TODOS_LOS_NIVELES
        : [];
    const nombres = normalizarNombre(entrada.nombres);
    const apellidos = normalizarNombre(entrada.apellidos);
    const servidores = [...new Set(empresas.map((empresa) => empresa.servidor))];
    const primera = conocidas.find((fila) => fila.servidor === empresas[0]!.servidor && fila.cod === empresas[0]!.cod);
    const creada = await this.prisma.usuario.create({
      data: {
        usuarioEsculapio: usuario,
        // Con un solo servidor ya se sabe dónde probar su clave; con varios se busca al entrar.
        servidorEsculapio: servidores.length === 1 ? servidores[0] : null,
        nombres,
        apellidos,
        nombre: nombreCompleto(nombres, apellidos),
        nombreConfirmado: true,
        rol: entrada.rol,
        rolAsignadoEn: new Date(),
        estadoAprobacion: 'APROBADO',
        tipoPersonalId: tipo.id,
        sedeId: primera?.sedeId ?? null,
        niveles: { create: niveles.map((nivel) => ({ nivel })) },
        servidoresAsignados: { create: servidores.map((servidor) => ({ servidor })) },
        empresasAsignadas: { create: empresas.map(({ servidor, cod }) => ({ servidor, empresaCod: cod })) },
      },
      select: { id: true, nombre: true, rol: true },
    });
    await this.prisma.historial.create({
      data: {
        usuarioId: actor.id,
        tipo: 'usuario',
        datosNuevos: { usuarioId: creada.id, creada: true, rol: entrada.rol, empresas },
      },
    });
    return creada;
  }
}
