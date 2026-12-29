import {
  Body,
  Controller,
  Get,
  HttpException,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { normalizarNombre } from '@sis/shared';
import { ArrayMaxSize, IsArray, IsIn, IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';
import type { Request } from 'express';
import { PrismaService } from '../../prisma/prisma.service';
import { AccesosEsculapioService } from './accesos-esculapio.service';
import { AprobarDto } from './auth.dto';
import { AuthService } from './auth.service';
import { liberarCasosDe } from './liberar-casos';
import { nivelesAlCambiarRol } from './niveles-por-defecto';
import { CualquierPermiso, PermisoGuard } from './permiso.guard';
import { limiteDe, PersonasService, ROLES_VALIDOS } from './personas.service';
import type { RolAcceso } from './reglas-acceso';
import { SesionGuard } from './sesion.guard';

class SinCorreoDto {
  @IsString()
  @MinLength(3)
  @MaxLength(80)
  nombre!: string;

  @IsString()
  @MinLength(7)
  @MaxLength(20)
  celular!: string;

  @IsUUID()
  sedeId!: string;

  @IsUUID()
  areaId!: string;

  @IsUUID()
  tipoPersonalId!: string;
}

class CrearPersonaDto {
  @IsString()
  @MinLength(1, { message: 'Escribe el usuario de Esculapio.' })
  @MaxLength(80)
  usuario!: string;

  @IsString()
  @MaxLength(80)
  nombres!: string;

  @IsString()
  @MaxLength(80)
  apellidos!: string;

  @IsIn(ROLES_VALIDOS as RolAcceso[])
  rol!: RolAcceso;

  @IsOptional()
  @IsArray()
  @IsIn(['N1', 'N2', 'N3'], { each: true })
  niveles?: string[];

  @IsArray()
  @ArrayMaxSize(100)
  empresas!: { servidor: string; cod: string }[];
}

@Controller('api/usuarios')
@UseGuards(SesionGuard, PermisoGuard)
export class UsuariosController {
  constructor(
    private readonly auth: AuthService,
    private readonly prisma: PrismaService,
    private readonly accesos: AccesosEsculapioService,
    private readonly personas: PersonasService,
  ) {}

  /** Deja lista a una persona de Esculapio (rol y empresas) antes de su primer ingreso. */
  @Post()
  @CualquierPermiso('usuarios.administrar')
  crear(@Req() peticion: Request, @Body() cuerpo: CrearPersonaDto) {
    return this.personas.crear(peticion.usuario!, cuerpo);
  }

  @Post(':id/aprobacion')
  @CualquierPermiso('usuarios.administrar')
  async aprobar(@Param('id', ParseUUIDPipe) id: string, @Body() cuerpo: AprobarDto, @Req() peticion: Request) {
    await this.personas.exigirGestion(peticion.usuario!, id);
    return this.auth.cambiarAprobacion(id, cuerpo.estado, peticion.usuario!.id);
  }

  /** Servidores de Esculapio y empresas que se pueden asignar a una persona. */
  @Get('catalogo-esculapio')
  @CualquierPermiso('usuarios.administrar')
  catalogoEsculapio(@Req() peticion: Request) {
    const limite = limiteDe(peticion.usuario!);
    return limite ? this.accesos.catalogoDe(limite) : this.accesos.catalogo();
  }

  /** Historial de cambios importantes (roles, bajas, claves, bloqueos y tickets cancelados). Solo para el super administrador. */
  @Get('historial')
  @CualquierPermiso('configuracion.editar')
  async historial(@Query('tipo') tipo?: string, @Query('limite') limite?: string) {
    const tipos = ['usuario', 'cancelacion', 'ticket_borrado', 'liberacion', 'clave_temporal', 'bloqueo_acceso'];
    const filtro = tipo && tipos.includes(tipo) ? [tipo] : tipos;
    const cantidad = Math.min(Math.max(Number(limite) || 100, 1), 300);
    const filas = await this.prisma.historial.findMany({
      where: { tipo: { in: filtro } },
      orderBy: { fecha: 'desc' },
      take: cantidad,
      select: {
        id: true,
        tipo: true,
        fecha: true,
        datosPrevios: true,
        datosNuevos: true,
        usuario: { select: { nombre: true } },
        ticket: { select: { numero: true } },
      },
    });
    const ids = new Set<string>();
    for (const fila of filas) {
      const nuevos = fila.datosNuevos as { usuarioId?: string } | null;
      if (fila.tipo === 'usuario' && nuevos?.usuarioId) ids.add(nuevos.usuarioId);
    }
    const afectados = ids.size
      ? await this.prisma.usuario.findMany({ where: { id: { in: [...ids] } }, select: { id: true, nombre: true } })
      : [];
    const nombreDe = new Map(afectados.map((fila) => [fila.id, fila.nombre]));
    return filas.map((fila) => {
      const nuevos = (fila.datosNuevos ?? {}) as Record<string, unknown>;
      const previos = (fila.datosPrevios ?? {}) as Record<string, unknown>;
      return {
        id: fila.id,
        tipo: fila.tipo,
        fecha: fila.fecha,
        quien: fila.usuario?.nombre ?? '—',
        sobre:
          fila.tipo === 'ticket_borrado' || fila.tipo === 'cancelacion'
            ? (fila.ticket?.numero ?? String(previos.numero ?? ''))
            : fila.tipo === 'usuario'
              ? (nombreDe.get(String(nuevos.usuarioId ?? '')) ?? '')
              : (fila.usuario?.nombre ?? ''),
        detalle: describirCambio(fila.tipo, previos, nuevos),
      };
    });
  }

  /** Los que no tienen rol asignado van primero y, después, los más recientes. */
  @Get()
  @CualquierPermiso('usuarios.administrar')
  async listar(
    @Req() peticion: Request,
    @Query('q') q?: string,
    @Query('sinRol') sinRol?: string,
    @Query('estado') estado?: string,
    @Query('pendientes') pendientes?: string,
  ) {
    const texto = typeof q === 'string' ? q.trim().slice(0, 60) : '';
    // Por defecto solo las personas activas; «inactivos» y «todos» sirven para volver a activarlas.
    const segunEstado =
      estado === 'todos'
        ? {}
        : estado === 'inactivos'
          ? { OR: [{ activo: false }, { deletedAt: { not: null } }] }
          : { activo: true, deletedAt: null };
    const filas = await this.prisma.usuario.findMany({
      where: {
        AND: [
          this.personas.visibles(peticion.usuario!),
          segunEstado,
          sinRol === '1' ? { rolAsignadoEn: null } : {},
          pendientes === '1' ? { estadoAprobacion: 'PENDIENTE' as const } : {},
          texto
            ? {
                OR: [
                  { nombre: { contains: texto, mode: 'insensitive' as const } },
                  { usuarioEsculapio: { contains: texto, mode: 'insensitive' as const } },
                ],
              }
            : {},
        ],
      },
      orderBy: [{ rolAsignadoEn: { sort: 'asc', nulls: 'first' } }, { createdAt: 'desc' }],
      take: 500,
      select: {
        id: true,
        createdAt: true,
        deletedAt: true,
        rolAsignadoEn: true,
        usuarioEsculapio: true,
        nombre: true,
        rol: true,
        superAdmin: true,
        activo: true,
        estadoAprobacion: true,
        esJefeArea: true,
        celular: true,
        correoGoogle: true,
        externa: true,
        correoNotificaciones: true,
        niveles: { select: { nivel: true } },
        servidoresAsignados: { select: { servidor: true }, orderBy: { servidor: 'asc' } },
        empresasAsignadas: { select: { servidor: true, empresaCod: true } },
        sede: { select: { id: true, nombre: true } },
        area: { select: { id: true, nombre: true } },
      },
    });
    // Una persona dada de baja cuenta como inactiva aunque su campo «activo» siga en verdadero.
    return filas.map(({ deletedAt, ...fila }) => ({ ...fila, activo: fila.activo && !deletedAt }));
  }

  @Patch(':id')
  @CualquierPermiso('usuarios.administrar')
  async editar(
    @Param('id', ParseUUIDPipe) id: string,
    @Body()
    cuerpo: {
      rol?: 'SOLICITANTE' | 'TECNICO' | 'ADMINISTRADOR';
      sedeId?: string;
      areaId?: string;
      activo?: boolean;
      esJefeArea?: boolean;
      niveles?: string[];
      servidores?: string[];
      empresas?: { servidor: string; cod: string }[];
    },
    @Req() peticion: Request,
  ) {
    const previo = await this.prisma.usuario.findUnique({
      where: { id },
      select: { rol: true, sedeId: true, areaId: true, activo: true, esJefeArea: true, externa: true },
    });
    const actor = peticion.usuario!;
    const limite = limiteDe(actor);
    if (cuerpo.activo === false && id === actor.id) {
      throw new HttpException(
        { code: 'forbidden', message: 'No puedes desactivarte a ti mismo.' },
        HttpStatus.FORBIDDEN,
      );
    }
    await this.personas.exigirGestion(actor, id);
    this.personas.exigirRol(actor, cuerpo.rol);
    if (limite && (cuerpo.sedeId || cuerpo.areaId)) {
      throw new HttpException(
        { code: 'forbidden', message: 'No puedes cambiar la empresa ni el área de esta persona.' },
        HttpStatus.FORBIDDEN,
      );
    }
    // Las personas de empresas externas pueden tener cualquier rol; lo único fijo es su empresa.
    if (previo?.externa && cuerpo.sedeId && cuerpo.sedeId !== previo.sedeId) {
      throw new HttpException(
        { code: 'forbidden', message: 'Las personas de empresas externas no cambian de empresa.' },
        HttpStatus.FORBIDDEN,
      );
    }
    if (limite) {
      // Quien maneja algunas sedes asigna solo esas; los servidores salen de ellas.
      if (cuerpo.empresas !== undefined) {
        await this.accesos.guardarDeSusSedes(id, cuerpo.empresas, limite, actor.id);
      }
    } else if (cuerpo.servidores !== undefined || cuerpo.empresas !== undefined) {
      await this.accesos.guardar(
        id,
        { servidores: cuerpo.servidores, empresas: cuerpo.empresas },
        peticion.usuario!.id,
      );
    }
    const nivelesIniciales = nivelesAlCambiarRol(previo?.rol, cuerpo.rol, cuerpo.niveles);
    if (nivelesIniciales) {
      await this.prisma.$transaction([
        this.prisma.usuarioNivelAtencion.deleteMany({ where: { usuarioId: id } }),
        this.prisma.usuarioNivelAtencion.createMany({
          data: nivelesIniciales.map((nivel) => ({ usuarioId: id, nivel: nivel as 'N1' | 'N2' | 'N3' })),
        }),
      ]);
    }
    if (Array.isArray(cuerpo.niveles)) {
      const validos = [
        ...new Set(cuerpo.niveles.filter((nivel): nivel is 'N1' | 'N2' | 'N3' => ['N1', 'N2', 'N3'].includes(nivel))),
      ];
      await this.prisma.$transaction([
        this.prisma.usuarioNivelAtencion.deleteMany({ where: { usuarioId: id } }),
        this.prisma.usuarioNivelAtencion.createMany({ data: validos.map((nivel) => ({ usuarioId: id, nivel })) }),
      ]);
    }
    const actualizado = await this.prisma.usuario.update({
      where: { id },
      data: {
        rol: cuerpo.rol,
        // Elegir un rol (aunque sea el mismo) deja al usuario como revisado.
        rolAsignadoEn: cuerpo.rol ? new Date() : undefined,
        sedeId: cuerpo.sedeId,
        areaId: cuerpo.areaId,
        activo: cuerpo.activo,
        esJefeArea: cuerpo.esJefeArea,
        // Solo se toca la baja cuando se pide activar o desactivar; cambiar el rol no reactiva a nadie.
        deletedAt: cuerpo.activo === undefined ? undefined : cuerpo.activo ? null : new Date(),
      },
      select: { id: true, nombre: true, rol: true, activo: true },
    });
    await this.prisma.historial.create({
      data: {
        usuarioId: peticion.usuario!.id,
        tipo: 'usuario',
        datosPrevios: previo ?? undefined,
        datosNuevos: { usuarioId: id, ...cuerpo },
      },
    });
    // Si deja de atender (baja o ya no es técnico), sus casos abiertos quedan sin responsable.
    const dejaDeAtender =
      previo?.rol === 'TECNICO' && (cuerpo.activo === false || (cuerpo.rol !== undefined && cuerpo.rol !== 'TECNICO'));
    if (dejaDeAtender) {
      await liberarCasosDe(
        this.prisma,
        this.auth.alLiberarCasos,
        { id, nombre: actualizado.nombre, sedeId: previo?.sedeId ?? null },
        peticion.usuario!.id,
      );
    }
    return actualizado;
  }

  @Post(':id/delegados')
  @CualquierPermiso('usuarios.administrar')
  async delegar(
    @Req() peticion: Request,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() cuerpo: { delegadoId: string; areaId: string },
  ) {
    await this.personas.exigirGestion(peticion.usuario!, id);
    await this.personas.exigirGestion(peticion.usuario!, cuerpo.delegadoId);
    return this.prisma.delegadoArea.upsert({
      where: { delegadoId_areaId: { delegadoId: cuerpo.delegadoId, areaId: cuerpo.areaId } },
      update: { jefeId: id, activo: true },
      create: { jefeId: id, delegadoId: cuerpo.delegadoId, areaId: cuerpo.areaId },
      select: { id: true, jefeId: true, delegadoId: true, areaId: true, activo: true },
    });
  }

  @Post('sin-correo')
  @CualquierPermiso('catalogos.editar')
  sinCorreo(@Body() cuerpo: SinCorreoDto) {
    return this.prisma.usuario.create({
      data: {
        nombre: normalizarNombre(cuerpo.nombre),
        nombreConfirmado: true,
        celular: cuerpo.celular.trim(),
        celularVerificado: false,
        rol: 'SOLICITANTE',
        estadoAprobacion: 'APROBADO',
        sedeId: cuerpo.sedeId,
        areaId: cuerpo.areaId,
        tipoPersonalId: cuerpo.tipoPersonalId,
      },
      select: { id: true, nombre: true, celular: true, rol: true, estadoAprobacion: true },
    });
  }
}

const ETIQUETA_ROL: Record<string, string> = {
  ADMINISTRADOR: 'Administrador',
  TECNICO: 'Técnico',
  SOLICITANTE: 'Solicitante',
};

/** Frase corta de lo que cambió, para que el administrador la lea sin conocer el sistema. */
export function describirCambio(
  tipo: string,
  previos: Record<string, unknown>,
  nuevos: Record<string, unknown>,
): string {
  if (tipo === 'ticket_borrado') return `Se borró el ticket «${String(previos.titulo ?? '')}».`;
  if (tipo === 'cancelacion') return `Se canceló «${String(previos.titulo ?? 'el ticket')}». Motivo: ${String(nuevos.motivo ?? '—')}`;
  if (tipo === 'liberacion') return 'Su caso quedó sin técnico porque la persona ya no atiende.';
  if (tipo === 'clave_temporal') return 'Se entregó una clave temporal.';
  if (tipo === 'bloqueo_acceso') return 'Se bloqueó el ingreso por demasiados intentos fallidos.';
  const partes: string[] = [];
  if (nuevos.creada === true) partes.push('Se creó la persona.');
  if (typeof nuevos.rol === 'string') {
    const antes = typeof previos.rol === 'string' ? (ETIQUETA_ROL[previos.rol] ?? previos.rol) : null;
    partes.push(`Rol: ${antes ? `${antes} → ` : ''}${ETIQUETA_ROL[nuevos.rol] ?? nuevos.rol}.`);
  }
  if (typeof nuevos.activo === 'boolean')
    partes.push(nuevos.activo ? 'Se activó la cuenta.' : 'Se desactivó la cuenta.');
  if (nuevos.estadoAprobacion === 'APROBADO') partes.push('Se aprobó el ingreso.');
  if (nuevos.estadoAprobacion === 'RECHAZADO') partes.push('Se rechazó el ingreso.');
  if (nuevos.niveles !== undefined) partes.push('Cambió los niveles de atención.');
  if (nuevos.servidores !== undefined || nuevos.empresas !== undefined)
    partes.push('Cambió sus servidores o empresas.');
  return partes.join(' ') || 'Se editó la cuenta.';
}
