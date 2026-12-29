import {
  Body,
  Controller,
  Delete,
  Get,
  HttpException,
  HttpStatus,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Req,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { IsBoolean, IsIn, IsInt, IsOptional, IsString, IsUUID, MaxLength, Min, MinLength } from 'class-validator';
import type { Request, Response } from 'express';
import { memoryStorage } from 'multer';
import { sedeDeAlcance } from '../auth/alcance-empresa';
import { CualquierPermiso, PermisoGuard } from '../auth/permiso.guard';
import { SesionGuard } from '../auth/sesion.guard';
import { CatalogosService } from './catalogos.service';

class SubcategoriaDto {
  @IsUUID()
  categoriaId!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(80)
  nombre!: string;
}

class UbicacionDto {
  @IsUUID()
  sedeId!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(80)
  nombre!: string;

  @IsOptional()
  @IsString()
  piso?: string;

  @IsOptional()
  @IsString()
  puesto?: string;
}

class AreaDto {
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  nombre!: string;

  @IsOptional()
  @IsUUID()
  sedeId?: string;

  /** Sede de Esculapio (p. ej. Campbell + CCM) si el área es solo de esa sede. */
  @IsOptional()
  @IsString()
  @MaxLength(80)
  empresaServidor?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  empresaCod?: string;

  @IsOptional()
  @IsString()
  @MaxLength(240)
  descripcion?: string;
}

class TipoPatchDto {
  @IsOptional()
  @IsString()
  nombre?: string;

  @IsOptional()
  @IsBoolean()
  celularPermitido?: boolean;

  @IsOptional()
  @IsBoolean()
  activo?: boolean;
}
class NombreDto {
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  nombre!: string;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  codigo?: string;
}

class TipoPersonalDto {
  @IsString()
  @MinLength(2)
  nombre!: string;

  @IsBoolean()
  celularPermitido!: boolean;

  @IsIn(['WEB', 'WHATSAPP', 'CORREO'])
  canalPreferido!: 'WEB' | 'WHATSAPP' | 'CORREO';

  @IsOptional()
  @IsString()
  descripcion?: string;
}

class AnsDto {
  @IsInt()
  @Min(1)
  primeraRespuestaValor!: number;

  @IsIn(['MINUTOS', 'HORAS', 'DIAS_HABILES'])
  primeraRespuestaUnidad!: 'MINUTOS' | 'HORAS' | 'DIAS_HABILES';

  @IsInt()
  @Min(1)
  solucionValor!: number;

  @IsIn(['MINUTOS', 'HORAS', 'DIAS_HABILES'])
  solucionUnidad!: 'MINUTOS' | 'HORAS' | 'DIAS_HABILES';
}

@Controller('api/catalogos')
@UseGuards(SesionGuard, PermisoGuard)
export class CatalogosController {
  constructor(private readonly catalogos: CatalogosService) {}

  @Get('categorias')
  categorias() {
    return this.catalogos.categorias();
  }

  @Post('categorias')
  @CualquierPermiso('catalogos.editar')
  crearCategoria(@Body() cuerpo: NombreDto) {
    return this.catalogos.crearCategoria(cuerpo.nombre);
  }

  @Post('subcategorias')
  @CualquierPermiso('catalogos.editar')
  crearSubcategoria(@Body() cuerpo: SubcategoriaDto) {
    return this.catalogos.crearSubcategoria(cuerpo.categoriaId, cuerpo.nombre);
  }

  @Get('sedes')
  sedes(@Req() peticion: Request) {
    const { alcance } = peticion.usuario!;
    return this.catalogos.sedes(alcance ? { empresas: alcance } : undefined);
  }

  /** Sedes de Esculapio para elegir en Áreas y en «Nueva persona». */
  @Get('sedes-esculapio')
  @CualquierPermiso('areas.editar', 'usuarios.administrar')
  sedesEsculapio(@Req() peticion: Request) {
    return this.catalogos.sedesEsculapio(peticion.usuario!.alcance);
  }

  /** Empresas entre las que la persona puede cambiar su vista (junto a su nombre). */
  @Get('empresas-activas')
  empresasActivas(@Req() peticion: Request) {
    const usuario = peticion.usuario!;
    return this.catalogos.empresasActivas({
      id: usuario.id,
      rol: usuario.rol,
      externa: usuario.externa,
      alcance: usuario.alcance,
    });
  }

  @Post('sedes')
  @CualquierPermiso('catalogos.editar')
  crearSede(@Body() cuerpo: NombreDto) {
    return this.catalogos.crearSede(cuerpo.nombre, cuerpo.codigo);
  }

  @Get('sedes/:id/logo')
  async verLogoSede(@Param('id', ParseUUIDPipe) id: string, @Res() respuesta: Response) {
    const logo = await this.catalogos.logoSedeArchivo(id);
    if (!logo) {
      throw new NotFoundException({ code: 'not_found', message: 'Esta sede no tiene logo.' });
    }
    respuesta.setHeader('Content-Type', logo.mime);
    respuesta.setHeader('Cache-Control', 'public, max-age=3600');
    respuesta.send(logo.buffer);
  }

  @Post('sedes/:id/logo')
  @CualquierPermiso('catalogos.editar')
  @UseInterceptors(
    FileInterceptor('archivo', {
      storage: memoryStorage(),
      limits: { fileSize: 2 * 1024 * 1024 },
    }),
  )
  logoSede(
    @Param('id', ParseUUIDPipe) id: string,
    @UploadedFile() archivo: { originalname: string; buffer: Buffer; mimetype: string; size: number },
  ) {
    if (!archivo) {
      throw new HttpException(
        { code: 'validation_error', message: 'Selecciona un archivo de logo.' },
        HttpStatus.BAD_REQUEST,
      );
    }
    return this.catalogos.guardarLogoSede(id, archivo);
  }

  @Post('ubicaciones')
  @CualquierPermiso('catalogos.editar')
  crearUbicacion(@Body() cuerpo: UbicacionDto) {
    return this.catalogos.crearUbicacion(cuerpo.sedeId, cuerpo.nombre, cuerpo.piso, cuerpo.puesto);
  }

  @Get('areas')
  areas(@Req() peticion: Request) {
    const sedeId =
      typeof peticion.query.sedeId === 'string' && peticion.query.sedeId ? peticion.query.sedeId : undefined;
    const texto = (clave: string) => (typeof peticion.query[clave] === 'string' ? String(peticion.query[clave]) : '');
    const empresa = { servidor: texto('servidor'), cod: texto('cod') };
    const { alcance } = peticion.usuario!;
    return this.catalogos.areas({
      sedeId,
      empresa: empresa.servidor && empresa.cod ? empresa : undefined,
      ambito: alcance ? { empresas: alcance } : undefined,
    });
  }

  @Post('areas')
  @CualquierPermiso('areas.editar')
  crearArea(@Req() peticion: Request, @Body() cuerpo: AreaDto) {
    const empresa =
      cuerpo.empresaServidor && cuerpo.empresaCod
        ? { servidor: cuerpo.empresaServidor, cod: cuerpo.empresaCod }
        : undefined;
    return this.catalogos.crearArea(
      cuerpo.nombre,
      { sedeId: cuerpo.sedeId, empresa },
      cuerpo.descripcion,
      peticion.usuario!.alcance,
    );
  }

  @Delete('areas/:id')
  @CualquierPermiso('areas.editar')
  eliminarArea(@Req() peticion: Request, @Param('id', ParseUUIDPipe) id: string) {
    return this.catalogos.eliminarArea(id, peticion.usuario!.alcance);
  }

  @Get('tipos-personal')
  tipos() {
    return this.catalogos.tiposPersonal();
  }

  @Post('tipos-personal')
  @CualquierPermiso('catalogos.editar')
  crearTipo(@Body() cuerpo: TipoPersonalDto) {
    return this.catalogos.crearTipoPersonal(cuerpo);
  }

  @Patch('tipos-personal/:id')
  @CualquierPermiso('catalogos.editar')
  editarTipo(@Param('id', ParseUUIDPipe) id: string, @Body() cuerpo: TipoPatchDto) {
    return this.catalogos.editarTipoPersonal(id, cuerpo);
  }

  @Get('prioridades')
  prioridades() {
    return this.catalogos.prioridades();
  }

  @Patch('prioridades/:id')
  @CualquierPermiso('catalogos.editar')
  ans(@Param('id', ParseUUIDPipe) id: string, @Body() cuerpo: AnsDto, @Req() peticion: Request) {
    return this.catalogos.actualizarAns(id, peticion.usuario!.id, cuerpo);
  }

  @Get('equipos')
  equipos(@Req() peticion: Request) {
    const usuario = peticion.usuario!;
    const ambito = sedeDeAlcance(usuario) ?? (usuario.rol === 'ADMINISTRADOR' ? undefined : usuario.sedeId);
    return this.catalogos.equipos(ambito ?? undefined);
  }

  @Post('esculapio/sincronizar')
  @CualquierPermiso('catalogos.editar')
  sincronizar() {
    return this.catalogos.sincronizarEsculapioSimulado();
  }
}
