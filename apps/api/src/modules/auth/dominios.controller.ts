import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { IsBoolean, IsOptional, IsString, IsUUID, MaxLength, MinLength, ValidateIf } from 'class-validator';
import type { Request } from 'express';
import { CualquierPermiso, PermisoGuard } from './permiso.guard';
import { SesionGuard } from './sesion.guard';
import { DominiosService } from './dominios.service';

class DominioDto {
  @IsString()
  @MinLength(3)
  @MaxLength(120)
  dominio!: string;

  /** Sin empresa: la persona elige entre las del grupo. */
  @IsOptional()
  @ValidateIf((_, valor) => valor !== null)
  @IsUUID()
  sedeId?: string | null;
}

class DominioPatchDto {
  @IsOptional()
  @ValidateIf((_, valor) => valor !== null)
  @IsUUID()
  sedeId?: string | null;

  @IsOptional()
  @IsBoolean()
  activo?: boolean;
}

/** Dominios que pueden ingresar con Google (solo quien administra usuarios). */
@Controller('api/dominios')
@UseGuards(SesionGuard, PermisoGuard)
@CualquierPermiso('usuarios.administrar')
export class DominiosController {
  constructor(private readonly dominios: DominiosService) {}

  @Get()
  listar() {
    return this.dominios.listar();
  }

  @Post()
  crear(@Body() cuerpo: DominioDto, @Req() peticion: Request) {
    return this.dominios.crear(cuerpo, quien(peticion));
  }

  @Patch(':id')
  editar(@Param('id', ParseUUIDPipe) id: string, @Body() cuerpo: DominioPatchDto, @Req() peticion: Request) {
    return this.dominios.editar(id, cuerpo, quien(peticion));
  }

  @Delete(':id')
  @HttpCode(200)
  eliminar(@Param('id', ParseUUIDPipe) id: string, @Req() peticion: Request) {
    return this.dominios.eliminar(id, quien(peticion));
  }
}

function quien(peticion: Request): string {
  return peticion.usuario?.id ?? 'desconocido';
}
