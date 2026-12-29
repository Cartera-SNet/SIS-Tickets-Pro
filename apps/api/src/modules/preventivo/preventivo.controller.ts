import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import { IsArray, IsIn, IsInt, IsOptional, IsString, IsUUID, Max, Min, MinLength } from 'class-validator';
import type { Request } from 'express';
import { sedeDeAlcance } from '../auth/alcance-empresa';
import { CualquierPermiso, PermisoGuard } from '../auth/permiso.guard';
import type { RolAcceso } from '../auth/reglas-acceso';
import { SesionGuard } from '../auth/sesion.guard';
import type { Frecuencia, ItemChecklist, ResultadoItem } from './preventivo-reglas';
import { PreventivoService } from './preventivo.service';
import { inicioDelMes } from '../../config/zona-horaria';

class EquipoDto {
  @IsOptional() @IsString() placa?: string;
  @IsOptional() @IsString() serial?: string;
  @IsString() @MinLength(2) tipo!: string;
  @IsOptional() @IsString() marca?: string;
  @IsOptional() @IsString() modelo?: string;
  @IsUUID() sedeId!: string;
  @IsOptional() @IsUUID() areaId?: string;
  @IsOptional() @IsUUID() ubicacionId?: string;
  @IsOptional() @IsUUID() responsableId?: string;
  @IsOptional() @IsString() estado?: string;
}

class PlanDto {
  @IsString() @MinLength(3) nombre!: string;
  @IsString() tipoEquipo!: string;
  @IsIn(['TRIMESTRAL', 'SEMESTRAL', 'ANUAL']) frecuencia!: Frecuencia;
  @IsArray() items!: ItemChecklist[];
  @IsOptional() @IsArray() areaIds?: string[];
  @IsOptional() @IsArray() equipoIds?: string[];
  @IsOptional() @IsInt() @Min(1) @Max(90) anticipacionDias?: number;
}

class ParametrosDto {
  @IsInt() @Min(1) @Max(90) anticipacionOrdenesDias!: number;
}

class EjecutarDto {
  @IsArray() resultados!: ResultadoItem[];
}

class ReprogramarDto {
  @IsString() fecha!: string;
  @IsString() @MinLength(4) motivo!: string;
}

class CorrectivoDto {
  @IsString() @MinLength(4) titulo!: string;
  @IsString() @MinLength(8) descripcion!: string;
}

class DelegadoDto {
  @IsUUID() delegadoId!: string;
  @IsUUID() areaId!: string;
}

function principal(peticion: Request) {
  const usuario = peticion.usuario!;
  return {
    id: usuario.id,
    rol: usuario.rol as RolAcceso,
    sedeId: usuario.sedeId,
    niveles: usuario.niveles,
    externa: usuario.externa,
  };
}

@Controller('api/preventivo')
@UseGuards(SesionGuard, PermisoGuard)
export class PreventivoController {
  constructor(private readonly preventivo: PreventivoService) {}

  @Get('equipos')
  @CualquierPermiso('catalogos.editar', 'preventivo.ejecutar', 'reportes.ver')
  equipos(@Req() peticion: Request, @Query('sede') sede?: string) {
    return this.preventivo.equipos(sedeDeAlcance(peticion.usuario!, sede));
  }

  @Get('tipos')
  @CualquierPermiso('catalogos.editar', 'preventivo.ejecutar', 'reportes.ver')
  tipos(@Req() peticion: Request, @Query('sede') sede?: string) {
    return this.preventivo.tiposInventario(sedeDeAlcance(peticion.usuario!, sede));
  }

  @Get('parametros')
  @CualquierPermiso('catalogos.editar', 'preventivo.ejecutar', 'reportes.ver', 'configuracion.editar')
  parametros() {
    return this.preventivo.parametros();
  }

  @Patch('parametros')
  @CualquierPermiso('catalogos.editar', 'configuracion.editar')
  guardarParametros(@Body() cuerpo: ParametrosDto) {
    return this.preventivo.guardarParametros(cuerpo);
  }

  @Post('equipos')
  @CualquierPermiso('catalogos.editar')
  crearEquipo(@Body() cuerpo: EquipoDto) {
    return this.preventivo.crearEquipo(cuerpo);
  }

  @Get('planes')
  @CualquierPermiso('catalogos.editar', 'preventivo.ejecutar', 'reportes.ver')
  planes(@Req() peticion: Request, @Query('sede') sede?: string) {
    return this.preventivo.planes(sedeDeAlcance(peticion.usuario!, sede));
  }

  @Post('planes')
  @CualquierPermiso('catalogos.editar', 'configuracion.editar', 'preventivo.ejecutar')
  crearPlan(@Req() peticion: Request, @Body() cuerpo: PlanDto) {
    const usuario = peticion.usuario!;
    return this.preventivo.crearPlan(cuerpo, usuario.externa ? sedeDeAlcance(usuario) : undefined);
  }

  @Post('generar')
  @CualquierPermiso('configuracion.editar', 'catalogos.editar', 'preventivo.ejecutar')
  generar(@Req() peticion: Request) {
    const usuario = peticion.usuario!;
    return this.preventivo.generar(new Date(), usuario.externa ? sedeDeAlcance(usuario) : undefined);
  }

  @Get('calendario')
  @CualquierPermiso('reportes.ver', 'preventivo.ejecutar')
  calendario(@Req() peticion: Request, @Query('mes') mes = '', @Query('sede') sede?: string) {
    const actual = mes || new Date().toISOString().slice(0, 7);
    return this.preventivo.calendario(actual, sedeDeAlcance(peticion.usuario!, sede));
  }

  @Get('cumplimiento')
  @CualquierPermiso('reportes.ver', 'preventivo.ejecutar')
  cumplimiento(
    @Req() peticion: Request,
    @Query('desde') desde: string,
    @Query('hasta') hasta: string,
    @Query('sede') sede?: string,
  ) {
    const inicio = desde || inicioDelMes().toISOString();
    const fin = hasta || inicioDelMes(new Date(), 1).toISOString();
    return this.preventivo.medir(inicio, fin, sedeDeAlcance(peticion.usuario!, sede));
  }

  @Post('vencer')
  @CualquierPermiso('configuracion.editar')
  vencer() {
    return this.preventivo.vencer();
  }

  @Get('equipos/:id/historial')
  @CualquierPermiso('catalogos.editar', 'reportes.ver', 'preventivo.ejecutar')
  historial(@Req() peticion: Request, @Param('id', ParseUUIDPipe) id: string) {
    const usuario = peticion.usuario!;
    return this.preventivo.historialEquipo(id, usuario.externa ? sedeDeAlcance(usuario) : undefined);
  }

  @Get('ordenes/:id')
  @CualquierPermiso('preventivo.ejecutar', 'reportes.ver')
  orden(@Req() peticion: Request, @Param('id', ParseUUIDPipe) id: string) {
    const usuario = peticion.usuario!;
    return this.preventivo.orden(id, usuario.externa ? sedeDeAlcance(usuario) : undefined);
  }

  @Post('ordenes/:id/ejecutar')
  @CualquierPermiso('preventivo.ejecutar')
  ejecutar(@Req() peticion: Request, @Param('id', ParseUUIDPipe) id: string, @Body() cuerpo: EjecutarDto) {
    return this.preventivo.ejecutar(principal(peticion), id, cuerpo.resultados);
  }

  @Post('ordenes/:id/reprogramar')
  @CualquierPermiso('preventivo.ejecutar')
  reprogramar(@Req() peticion: Request, @Param('id', ParseUUIDPipe) id: string, @Body() cuerpo: ReprogramarDto) {
    return this.preventivo.reprogramar(principal(peticion), id, cuerpo.fecha, cuerpo.motivo);
  }

  @Post('ordenes/:id/correctivo')
  @CualquierPermiso('preventivo.ejecutar', 'tickets.crear')
  correctivo(@Req() peticion: Request, @Param('id', ParseUUIDPipe) id: string, @Body() cuerpo: CorrectivoDto) {
    return this.preventivo.correctivo(principal(peticion), id, cuerpo.titulo, cuerpo.descripcion);
  }

  @Get('delegados')
  @CualquierPermiso('tickets.ver_propios', 'usuarios.administrar')
  delegados(@Req() peticion: Request, @Query('areaId') areaId?: string) {
    const usuario = peticion.usuario!;
    return this.preventivo.delegados(areaId, usuario.externa ? sedeDeAlcance(usuario) : undefined);
  }

  @Post('delegados')
  @CualquierPermiso('tickets.ver_propios', 'usuarios.administrar')
  delegar(@Req() peticion: Request, @Body() cuerpo: DelegadoDto) {
    return this.preventivo.registrarDelegado(peticion.usuario!.id, cuerpo.delegadoId, cuerpo.areaId);
  }
}
