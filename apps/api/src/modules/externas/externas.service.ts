import { ConflictException, HttpException, HttpStatus, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { esNombrePersonaValido, nombreCompleto, normalizarNombre } from '@sis/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { AuthService } from '../auth/auth.service';
import { hashToken, tokenOpaco } from '../auth/cripto';
import { liberarCasosDe } from '../auth/liberar-casos';
import { claveTemporal, correoValido, hashClave, nombreEmpresaExterna, usuarioLocalValido } from './clave';

export const HORAS_INVITACION = 48;
/** Días que dura una clave temporal: pasado ese tiempo hay que pedir otra. */
export const DIAS_CLAVE_TEMPORAL = 3;

export type ModoAcceso = 'ENLACE' | 'CLAVE';
export type RolCuenta = 'SOLICITANTE' | 'TECNICO' | 'ADMINISTRADOR';
export const NIVELES_VALIDOS = ['N1', 'N2', 'N3'] as const;

function malPedido(message: string): HttpException {
  return new HttpException({ code: 'validation_error', message }, HttpStatus.BAD_REQUEST);
}

@Injectable()
export class ExternasService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly auth?: AuthService,
  ) {}

  async listarEmpresas() {
    const filas = await this.prisma.sede.findMany({
      where: { esExterna: true, deletedAt: null },
      orderBy: { nombre: 'asc' },
      select: {
        id: true,
        nombre: true,
        nit: true,
        contacto: true,
        activo: true,
        _count: { select: { usuarios: { where: { externa: true, deletedAt: null } } } },
      },
    });
    return filas.map(({ _count, ...resto }) => ({ ...resto, cuentas: _count.usuarios }));
  }

  async crearEmpresa(entrada: { nombre: string; nit?: string; contacto?: string }) {
    const nombre = nombreEmpresaExterna(entrada.nombre);
    if (nombre.length < 2) throw malPedido('Escribe el nombre de la empresa.');
    await this.exigirNombreLibre(nombre);
    try {
      return await this.prisma.sede.create({
        data: { nombre, esExterna: true, nit: limpiar(entrada.nit), contacto: limpiar(entrada.contacto) },
        select: { id: true, nombre: true, nit: true, contacto: true, activo: true },
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException({ code: 'conflict', message: 'Ya existe una empresa con ese nombre.' });
      }
      throw error;
    }
  }

  async editarEmpresa(id: string, entrada: { nombre?: string; nit?: string; contacto?: string; activo?: boolean }) {
    const actual = await this.prisma.sede.findFirst({ where: { id, esExterna: true, deletedAt: null } });
    if (!actual) throw new NotFoundException({ code: 'not_found', message: 'No se encontró la empresa.' });
    const datos: Prisma.SedeUpdateInput = {};
    if (entrada.nombre !== undefined) {
      const nombre = nombreEmpresaExterna(entrada.nombre);
      if (nombre.length < 2) throw malPedido('Escribe el nombre de la empresa.');
      if (nombre.toLowerCase() !== actual.nombre.toLowerCase()) await this.exigirNombreLibre(nombre);
      datos.nombre = nombre;
    }
    if (entrada.nit !== undefined) datos.nit = limpiar(entrada.nit);
    if (entrada.contacto !== undefined) datos.contacto = limpiar(entrada.contacto);
    if (entrada.activo !== undefined) datos.activo = entrada.activo;
    return this.prisma.sede.update({
      where: { id },
      data: datos,
      select: { id: true, nombre: true, nit: true, contacto: true, activo: true },
    });
  }

  async listarCuentas(empresaId?: string) {
    const filas = await this.prisma.usuario.findMany({
      where: { externa: true, deletedAt: null, ...(empresaId ? { sedeId: empresaId } : {}) },
      orderBy: [{ sedeId: 'asc' }, { nombre: 'asc' }],
      take: 300,
      select: {
        id: true,
        nombre: true,
        correoNotificaciones: true,
        usuarioLocal: true,
        activo: true,
        estadoAprobacion: true,
        debeCambiarClave: true,
        claveHash: true,
        rol: true,
        niveles: { select: { nivel: true } },
        sede: { select: { id: true, nombre: true } },
        invitaciones: {
          where: { usadoEn: null, expira: { gt: new Date() } },
          select: { id: true },
          take: 1,
        },
      },
    });
    return filas.map(({ claveHash, invitaciones, niveles, ...cuenta }) => ({
      ...cuenta,
      niveles: niveles.map((fila) => fila.nivel),
      // «Invitada»: aún no creó su clave. «Clave temporal»: entra, pero debe cambiarla.
      estadoAcceso: claveHash
        ? cuenta.debeCambiarClave
          ? 'CLAVE_TEMPORAL'
          : 'ACTIVA'
        : invitaciones.length > 0
          ? 'INVITADA'
          : 'SIN_ACCESO',
    }));
  }

  async crearCuenta(entrada: {
    empresaId: string;
    nombres: string;
    apellidos: string;
    /** Correo o usuario: hace falta al menos uno de los dos. */
    correo?: string;
    usuario?: string;
    modo: ModoAcceso;
    /** Sin indicar, la persona entra como solicitante. */
    rol?: RolCuenta;
    /** Solo para técnicos; sin indicar tiene los tres. */
    niveles?: string[];
  }) {
    const rol: RolCuenta = entrada.rol ?? 'SOLICITANTE';
    const empresa = await this.prisma.sede.findFirst({
      where: { id: entrada.empresaId, esExterna: true, deletedAt: null, activo: true },
      select: { id: true },
    });
    if (!empresa) throw malPedido('Elige una empresa externa activa.');
    if (!esNombrePersonaValido(entrada.nombres) || !esNombrePersonaValido(entrada.apellidos)) {
      throw malPedido('Escribe los nombres y los apellidos.');
    }
    const correo = entrada.correo?.trim().toLowerCase() || null;
    const usuario = entrada.usuario?.trim() || null;
    if (!correo && !usuario) throw malPedido('Escribe el correo o el usuario (al menos uno de los dos).');
    if (correo && !correoValido(correo)) throw malPedido('Escribe un correo válido.');
    if (usuario && !usuarioLocalValido(usuario)) {
      throw malPedido('El usuario solo puede tener letras, números, punto, guion y guion bajo.');
    }
    await this.exigirDatosLibres(correo, usuario);
    const tipo = await this.prisma.tipoPersonal.findFirst({
      where: { deletedAt: null, activo: true },
      orderBy: { nombre: 'asc' },
      select: { id: true },
    });
    if (!tipo)
      throw new HttpException({ code: 'internal_error', message: 'No hay tipos de personal configurados.' }, 503);
    let creada;
    try {
      creada = await this.prisma.usuario.create({
        data: {
          nombre: nombreCompleto(entrada.nombres, entrada.apellidos),
          nombres: normalizarNombre(entrada.nombres),
          apellidos: normalizarNombre(entrada.apellidos),
          nombreConfirmado: true,
          externa: true,
          usuarioLocal: usuario,
          correoNotificaciones: correo,
          rol,
          rolAsignadoEn: new Date(),
          estadoAprobacion: 'APROBADO',
          tipoPersonalId: tipo.id,
          sedeId: empresa.id,
          niveles:
            rol === 'TECNICO' ? { create: nivelesValidos(entrada.niveles).map((nivel) => ({ nivel })) } : undefined,
        },
        select: { id: true },
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException({ code: 'conflict', message: 'Ese correo o usuario ya está en uso.' });
      }
      throw error;
    }
    return { id: creada.id, ...(await this.entregarAcceso(creada.id, entrada.modo)) };
  }

  /** Cuenta nueva de acceso: enlace nuevo (borra la clave actual) o clave temporal nueva. */
  async accesoNuevo(usuarioId: string, modo: ModoAcceso) {
    const cuenta = await this.prisma.usuario.findFirst({
      where: { id: usuarioId, externa: true, deletedAt: null },
      select: { id: true },
    });
    if (!cuenta) throw new NotFoundException({ code: 'not_found', message: 'No se encontró la cuenta.' });
    await this.prisma.sesion.deleteMany({ where: { usuarioId } });
    return this.entregarAcceso(usuarioId, modo);
  }

  /** El administrador nunca ve claves: solo un enlace de un solo uso o una clave temporal que se cambia al entrar. */
  private async entregarAcceso(
    usuarioId: string,
    modo: ModoAcceso,
  ): Promise<{ modo: 'ENLACE'; token: string; vence: Date } | { modo: 'CLAVE'; claveTemporal: string }> {
    await this.prisma.invitacionCuenta.updateMany({
      where: { usuarioId, usadoEn: null },
      data: { usadoEn: new Date() },
    });
    if (modo === 'CLAVE') {
      const clave = claveTemporal();
      await this.prisma.usuario.update({
        where: { id: usuarioId },
        data: { claveHash: await hashClave(clave), debeCambiarClave: true },
      });
      await this.prisma.historial.create({
        data: {
          usuarioId,
          tipo: 'clave_temporal',
          datosNuevos: { vence: new Date(Date.now() + DIAS_CLAVE_TEMPORAL * 86_400_000).toISOString() },
        },
      });
      return { modo: 'CLAVE', claveTemporal: clave };
    }
    const token = tokenOpaco();
    const vence = new Date(Date.now() + HORAS_INVITACION * 60 * 60 * 1000);
    await this.prisma.$transaction([
      this.prisma.usuario.update({ where: { id: usuarioId }, data: { claveHash: null, debeCambiarClave: false } }),
      this.prisma.invitacionCuenta.create({ data: { usuarioId, tokenHash: hashToken(token), expira: vence } }),
    ]);
    return { modo: 'ENLACE', token, vence };
  }

  async cambiarEstado(usuarioId: string, activo: boolean, actorId: string) {
    const cuenta = await this.prisma.usuario.findFirst({
      where: { id: usuarioId, externa: true, deletedAt: null },
      select: { id: true, nombre: true, rol: true, sedeId: true, activo: true },
    });
    if (!cuenta) throw new NotFoundException({ code: 'not_found', message: 'No se encontró la cuenta.' });
    if (!activo) await this.prisma.sesion.deleteMany({ where: { usuarioId } });
    const actualizada = await this.prisma.usuario.update({
      where: { id: usuarioId },
      data: { activo },
      select: { id: true, activo: true },
    });
    await this.prisma.historial.create({
      data: {
        usuarioId: actorId,
        tipo: 'usuario',
        datosPrevios: { activo: cuenta.activo },
        datosNuevos: { usuarioId, activo },
      },
    });
    if (!activo && cuenta.rol === 'TECNICO') {
      await liberarCasosDe(this.prisma, this.auth?.alLiberarCasos, cuenta, actorId);
    }
    return actualizada;
  }

  private async exigirNombreLibre(nombre: string): Promise<void> {
    const repetida = await this.prisma.sede.findFirst({
      where: { deletedAt: null, nombre: { equals: nombre, mode: 'insensitive' } },
      select: { id: true },
    });
    if (repetida) throw new ConflictException({ code: 'conflict', message: 'Ya existe una empresa con ese nombre.' });
  }

  private async exigirDatosLibres(correo: string | null, usuario: string | null): Promise<void> {
    const repetido = await this.prisma.usuario.findFirst({
      where: {
        deletedAt: null,
        OR: [
          // El correo no puede ser el de otra cuenta externa ni el de una persona del grupo.
          ...(correo
            ? [
                { externa: true, correoNotificaciones: { equals: correo, mode: 'insensitive' as const } },
                { externa: false, correoNotificaciones: { equals: correo, mode: 'insensitive' as const } },
                { correoGoogle: { equals: correo, mode: 'insensitive' as const } },
              ]
            : []),
          ...(usuario
            ? [
                { usuarioLocal: { equals: usuario, mode: 'insensitive' as const } },
                { usuarioEsculapio: { equals: usuario, mode: 'insensitive' as const } },
              ]
            : []),
        ],
      },
      select: { id: true },
    });
    if (repetido) throw new ConflictException({ code: 'conflict', message: 'Ese correo o usuario ya está en uso.' });
  }
}

/** Niveles de atención válidos y sin repetir; si no se indican, los tres. */
export function nivelesValidos(niveles?: string[]): ('N1' | 'N2' | 'N3')[] {
  if (!Array.isArray(niveles)) return [...NIVELES_VALIDOS];
  return [...new Set(niveles)].filter((nivel): nivel is 'N1' | 'N2' | 'N3' =>
    (NIVELES_VALIDOS as readonly string[]).includes(nivel),
  );
}

function limpiar(texto?: string): string | null {
  const limpio = texto?.replace(/\s+/g, ' ').trim();
  return limpio ? limpio.slice(0, 120) : null;
}
