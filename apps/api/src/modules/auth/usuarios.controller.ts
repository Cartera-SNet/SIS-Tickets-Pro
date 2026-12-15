import { Body, Controller, Get, HttpException, HttpStatus, Param, ParseUUIDPipe, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import { normalizarNombre } from '@sis/shared';
import { IsString, IsUUID, MaxLength, MinLength } from 'class-validator';
import type { Request } from 'express';
import { PrismaService } from '../../prisma/prisma.service';
import { AprobarDto } from './auth.dto';
import { AuthService } from './auth.service';
import { nivelesAlCambiarRol } from './niveles-por-defecto';
import { CualquierPermiso, PermisoGuard } from './permiso.guard';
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

@Controller('api/usuarios')
@UseGuards(SesionGuard, PermisoGuard)
export class UsuariosController {
  constructor(
    private readonly auth: AuthService,
    private readonly prisma: PrismaService,
  ) {}

  @Post(':id/aprobacion')
  @CualquierPermiso('usuarios.administrar')
  aprobar(@Param('id', ParseUUIDPipe) id: string, @Body() cuerpo: AprobarDto) {
    return this.auth.cambiarAprobacion(id, cuerpo.estado);
  }

  /** Los que no tienen rol asignado van primero y, después, los más recientes. */
  @Get()
  @CualquierPermiso('usuarios.administrar')
  listar(@Query('q') q?: string, @Query('sinRol') sinRol?: string) {
    const texto = typeof q === 'string' ? q.trim().slice(0, 60) : '';
    return this.prisma.usuario.findMany({
      where: {
        deletedAt: null,
        ...(sinRol === '1' ? { rolAsignadoEn: null } : {}),
        ...(texto
          ? {
              OR: [
                { nombre: { contains: texto, mode: 'insensitive' } },
                { usuarioEsculapio: { contains: texto, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      orderBy: [{ rolAsignadoEn: { sort: 'asc', nulls: 'first' } }, { createdAt: 'desc' }],
      take: 200,
      select: {
        id: true,
        createdAt: true,
        rolAsignadoEn: true,
        usuarioEsculapio: true,
        nombre: true,
        rol: true,
        activo: true,
        esJefeArea: true,
        celular: true,
        correoGoogle: true,
        externa: true,
        correoNotificaciones: true,
        niveles: { select: { nivel: true } },
        sede: { select: { id: true, nombre: true } },
        area: { select: { id: true, nombre: true } },
      },
    });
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
    },
    @Req() peticion: Request,
  ) {
    const previo = await this.prisma.usuario.findUnique({
      where: { id },
      select: { rol: true, sedeId: true, areaId: true, activo: true, esJefeArea: true, externa: true },
    });
    if (previo?.externa && ((cuerpo.rol && cuerpo.rol !== 'SOLICITANTE') || (cuerpo.sedeId && cuerpo.sedeId !== previo.sedeId))) {
      throw new HttpException(
        { code: 'forbidden', message: 'Las personas de empresas externas solo pueden ser solicitantes de su empresa.' },
        HttpStatus.FORBIDDEN,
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
        deletedAt: cuerpo.activo === false ? new Date() : null,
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
    return actualizado;
  }

  @Post(':id/delegados')
  @CualquierPermiso('usuarios.administrar')
  delegar(@Param('id', ParseUUIDPipe) id: string, @Body() cuerpo: { delegadoId: string; areaId: string }) {
    return this.prisma.delegadoArea.upsert({
      where: { delegadoId_areaId: { delegadoId: cuerpo.delegadoId, areaId: cuerpo.areaId } },
      update: { jefeId: id, activo: true },
      create: { jefeId: id, delegadoId: cuerpo.delegadoId, areaId: cuerpo.areaId },
      select: { id: true, jefeId: true, delegadoId: true, areaId: true, activo: true },
    });
  }

  @Post('sin-correo')
  @CualquierPermiso('usuarios.administrar')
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
