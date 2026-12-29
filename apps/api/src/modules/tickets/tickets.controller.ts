import {
  Body,
  Controller,
  Delete,
  Get,
  HttpException,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import type { Request } from 'express';
import { memoryStorage } from 'multer';
import { CualquierPermiso, PermisoGuard } from '../auth/permiso.guard';
import { SesionGuard } from '../auth/sesion.guard';
import type { RolAcceso } from '../auth/reglas-acceso';
import { ESTADOS_TICKET, type EstadoTicket } from './maquina-estados';
import { AsisTicketService } from './asis-ticket.service';
import { TicketsService } from './tickets.service';

class CrearTicketDto {
  @IsOptional()
  @IsUUID()
  categoriaId?: string;

  @IsOptional()
  @IsUUID()
  subcategoriaId?: string;

  @IsOptional()
  @IsArray()
  @IsUUID('4', { each: true })
  subcategoriaIds?: string[];

  @IsOptional()
  @IsString()
  @MaxLength(500)
  observacionCategoria?: string;

  @IsOptional()
  @IsString()
  @MinLength(4)
  @MaxLength(120)
  titulo?: string;

  @IsString()
  @MinLength(8)
  @MaxLength(4000)
  descripcion!: string;

  @IsOptional()
  @IsUUID()
  ubicacionId?: string;

  @IsOptional()
  @IsUUID()
  sedeId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  empresaServidor?: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  empresaCod?: string;

  @IsOptional()
  @IsUUID()
  areaId?: string;

  @IsOptional()
  @IsUUID()
  equipoId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  equipoNombre?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  equipoSerial?: string;

  @IsOptional()
  @IsBoolean()
  puedeTrabajar?: boolean;

  @IsOptional()
  @IsInt()
  @Min(1)
  personas?: number;

  @IsOptional()
  @IsBoolean()
  areaCompleta?: boolean;
}

class ConfirmarDto {
  @IsBoolean()
  confirmar!: boolean;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(5)
  calificacion?: number;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  comentario?: string;
}

class TituloDto {
  @IsString()
  @MinLength(4)
  @MaxLength(80)
  titulo!: string;
}

class BorrarDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(500)
  @IsUUID('4', { each: true })
  ids!: string[];

  @IsString()
  @MaxLength(40)
  confirmacion!: string;
}

class MensajeDto {
  @IsString()
  @MinLength(1)
  @MaxLength(4000)
  contenido!: string;
}

class EquipoTicketDto {
  @IsOptional()
  @IsUUID()
  equipoId?: string | null;
}

class EstadoDto {
  @IsIn(ESTADOS_TICKET)
  estado!: EstadoTicket;

  @IsOptional()
  @IsString()
  solucionAplicada?: string;

  @IsOptional()
  @IsString()
  motivo?: string;

  @IsOptional()
  @IsString()
  causa?: string;
}

@Controller('api/tickets')
@UseGuards(SesionGuard, PermisoGuard)
export class TicketsController {
  constructor(
    private readonly tickets: TicketsService,
    private readonly asis: AsisTicketService,
  ) {}

  @Get()
  @CualquierPermiso('tickets.ver_propios', 'tickets.ver_sede')
  listar(@Req() peticion: Request, @Query('limit') limite?: string, @Query('cursor') cursor?: string) {
    const pedido = Number(limite ?? 20);
    const texto = (clave: string) => (typeof peticion.query[clave] === 'string' ? (peticion.query[clave] as string) : undefined);
    const pagina = Number(texto('pagina'));
    return this.tickets.listar(principalDe(peticion), Number.isInteger(pedido) ? pedido : 20, cursor, {
      categoriaId: texto('categoriaId'),
      nivel: texto('nivel'),
      estado: texto('estado'),
      sedeId: texto('sedeId'),
      empresaCod: texto('empresaCod'),
      canal: texto('canal'),
      q: texto('q'),
      ver: texto('ver'),
      pagina: Number.isInteger(pagina) && pagina > 0 ? pagina : undefined,
      orden: texto('orden'),
      sentido: texto('sentido'),
    });
  }

  @Post('plazos')
  @CualquierPermiso('configuracion.editar')
  plazos() {
    return this.tickets.revisarPlazos();
  }

  /** Tickets propios abiertos que todavía no tienen un título escrito por la persona. */
  @Get('sin-titulo')
  @CualquierPermiso('tickets.ver_propios', 'tickets.ver_sede')
  sinTitulo(@Req() peticion: Request) {
    return this.tickets.sinTitulo(principalDe(peticion));
  }

  /** Borra tickets (quedan en la base). Solo administradores y escribiendo «Confirmar». */
  @Post('borrar')
  @CualquierPermiso('tickets.borrar')
  borrar(@Req() peticion: Request, @Body() cuerpo: BorrarDto) {
    return this.tickets.borrar(principalDe(peticion), cuerpo.ids, cuerpo.confirmacion);
  }

  /** Empresas para las que la persona puede abrir un ticket (si es más de una, elige en «Nuevo ticket»). */
  @Get('empresas-para-crear')
  @CualquierPermiso('tickets.crear')
  empresasParaCrear(@Req() peticion: Request) {
    return this.tickets.empresasPermitidasParaCrear(
      peticion.usuario!.id,
      empresaDeLaSesion(peticion),
      peticion.usuario!.empresasDisponibles ?? [],
    );
  }

  @Get('asignacion/carga')
  @CualquierPermiso('tickets.asignar', 'tickets.escalar')
  carga(@Req() peticion: Request, @Query('sedeId') sedeId?: string) {
    return this.tickets.carga(principalDe(peticion), typeof sedeId === 'string' ? sedeId : undefined);
  }

  @Get(':id')
  @CualquierPermiso('tickets.ver_propios', 'tickets.ver_sede')
  detalle(@Req() peticion: Request, @Param('id', ParseUUIDPipe) id: string) {
    return this.tickets.detalle(principalDe(peticion), id);
  }

  @Post(':id/titulo')
  @CualquierPermiso('tickets.ver_propios', 'tickets.ver_sede')
  ponerTitulo(@Req() peticion: Request, @Param('id', ParseUUIDPipe) id: string, @Body() cuerpo: TituloDto) {
    return this.tickets.ponerTitulo(principalDe(peticion), id, cuerpo.titulo);
  }

  /** ASIS lee el caso que acaba de abrir el solicitante (una sola vez). */
  @Post(':id/asis/iniciar')
  @CualquierPermiso('tickets.ver_propios', 'tickets.ver_sede')
  asisIniciar(@Req() peticion: Request, @Param('id', ParseUUIDPipe) id: string) {
    return this.asis.iniciar(peticion.usuario!.id, id);
  }

  @Post(':id/asis/pedir-tecnico')
  @CualquierPermiso('tickets.ver_propios', 'tickets.ver_sede')
  asisPedirTecnico(@Req() peticion: Request, @Param('id', ParseUUIDPipe) id: string) {
    return this.asis.pedirTecnico(peticion.usuario!.id, id);
  }

  @Post(':id/asis/resuelto')
  @CualquierPermiso('tickets.ver_propios', 'tickets.ver_sede')
  asisResuelto(@Req() peticion: Request, @Param('id', ParseUUIDPipe) id: string) {
    return this.asis.resuelto(peticion.usuario!.id, id);
  }

  @Post(':id/mensajes')
  @CualquierPermiso('tickets.ver_propios', 'tickets.ver_sede')
  comentar(@Req() peticion: Request, @Param('id', ParseUUIDPipe) id: string, @Body() cuerpo: MensajeDto) {
    return this.tickets.comentar(principalDe(peticion), id, cuerpo.contenido);
  }

  @Get(':id/adjuntos')
  @CualquierPermiso('tickets.ver_propios', 'tickets.ver_sede')
  listarAdjuntos(@Req() peticion: Request, @Param('id', ParseUUIDPipe) id: string) {
    return this.tickets.listarAdjuntos(principalDe(peticion), id);
  }

  @Post(':id/adjuntos')
  @CualquierPermiso('tickets.ver_propios', 'tickets.ver_sede')
  adjuntarJson(
    @Req() peticion: Request,
    @Param('id', ParseUUIDPipe) id: string,
    @Body()
    cuerpo: {
      mensaje?: string;
      nombre?: string;
      mime?: string;
      base64?: string;
    },
  ) {
    // Canal principal: JSON + base64 (Railway decodifica y guarda BYTEA en Neon).
    if (typeof cuerpo?.base64 === 'string' && cuerpo.base64.trim()) {
      return this.tickets.adjuntarBase64(
        principalDe(peticion),
        id,
        {
          nombre: typeof cuerpo.nombre === 'string' ? cuerpo.nombre : 'evidencia.bin',
          mime: typeof cuerpo.mime === 'string' ? cuerpo.mime : 'application/octet-stream',
          base64: cuerpo.base64,
        },
        { mensajeRespuesta: typeof cuerpo.mensaje === 'string' ? cuerpo.mensaje : undefined },
      );
    }
    throw new HttpException(
      { code: 'validation_error', message: 'Envía la evidencia en JSON con nombre, mime y base64.' },
      HttpStatus.BAD_REQUEST,
    );
  }

  @Post(':id/adjuntos/multipart')
  @CualquierPermiso('tickets.ver_propios', 'tickets.ver_sede')
  @UseInterceptors(
    FileInterceptor('archivo', {
      storage: memoryStorage(),
      limits: { fileSize: 5 * 1024 * 1024 },
    }),
  )
  adjuntarMultipart(
    @Req() peticion: Request,
    @Param('id', ParseUUIDPipe) id: string,
    @UploadedFile() archivo: { originalname: string; buffer: Buffer; mimetype: string; size: number },
    @Body() cuerpo: { mensaje?: string },
  ) {
    if (!archivo) {
      throw new HttpException(
        { code: 'validation_error', message: 'Debes seleccionar un archivo.' },
        HttpStatus.BAD_REQUEST,
      );
    }
    return this.tickets.adjuntar(principalDe(peticion), id, archivo, {
      mensajeRespuesta: typeof cuerpo?.mensaje === 'string' ? cuerpo.mensaje : undefined,
    });
  }

  @Get(':id/adjuntos/:adjuntoId')
  @CualquierPermiso('tickets.ver_propios', 'tickets.ver_sede')
  descargar(
    @Req() peticion: Request,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('adjuntoId', ParseUUIDPipe) adjuntoId: string,
    @Query('ver') ver?: string,
    @Query('formato') formato?: string,
  ) {
    if (formato === 'base64') {
      return this.tickets.descargarBase64(principalDe(peticion), id, adjuntoId);
    }
    return this.tickets.descargar(principalDe(peticion), id, adjuntoId, ver === '1' || ver === 'true');
  }

  @Delete(':id/adjuntos/:adjuntoId')
  @CualquierPermiso('tickets.ver_propios', 'tickets.ver_sede')
  quitarAdjunto(
    @Req() peticion: Request,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('adjuntoId', ParseUUIDPipe) adjuntoId: string,
  ) {
    return this.tickets.quitarAdjunto(principalDe(peticion), id, adjuntoId);
  }

  @Post(':id/escalar')
  @CualquierPermiso('tickets.escalar')
  escalar(
    @Req() peticion: Request,
    @Param('id', ParseUUIDPipe) id: string,
    @Body()
    cuerpo: {
      nivelDestino: 'N1' | 'N2' | 'N3';
      responsableId: string;
      observacion?: string;
      motivo?: string;
      acciones?: string;
      empresaServidor?: string;
      empresaCod?: string;
    },
  ) {
    const empresa =
      cuerpo.empresaServidor && cuerpo.empresaCod
        ? { servidor: String(cuerpo.empresaServidor), cod: String(cuerpo.empresaCod) }
        : undefined;
    return this.tickets.escalar(principalDe(peticion), id, { ...cuerpo, empresa });
  }

  @Get(':id/ruta')
  @CualquierPermiso('tickets.ver_propios', 'tickets.ver_sede')
  ruta(@Req() peticion: Request, @Param('id', ParseUUIDPipe) id: string) {
    return this.tickets.ruta(principalDe(peticion), id);
  }

  @Post(':id/asignar')
  @CualquierPermiso('tickets.asignar')
  asignar(
    @Req() peticion: Request,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() cuerpo: { responsableId: string; empresaServidor?: string; empresaCod?: string },
  ) {
    const empresa =
      cuerpo.empresaServidor && cuerpo.empresaCod
        ? { servidor: String(cuerpo.empresaServidor), cod: String(cuerpo.empresaCod) }
        : undefined;
    return this.tickets.asignar(principalDe(peticion), id, cuerpo.responsableId, empresa);
  }

  @Post(':id/reabrir-descarte')
  @CualquierPermiso('descartes.revisar')
  reabrir(@Req() peticion: Request, @Param('id', ParseUUIDPipe) id: string) {
    return this.tickets.reabrirDescarte(principalDe(peticion), id);
  }

  @Post(':id/confirmacion')
  @CualquierPermiso('tickets.calificar')
  confirmar(@Req() peticion: Request, @Param('id', ParseUUIDPipe) id: string, @Body() cuerpo: ConfirmarDto) {
    return this.tickets.confirmar(principalDe(peticion), id, cuerpo);
  }

  @Post()
  @CualquierPermiso('tickets.crear')
  crear(@Req() peticion: Request, @Body() cuerpo: CrearTicketDto) {
    return this.tickets.crear(
      peticion.usuario!.id,
      {
        ...cuerpo,
        tituloPropio: Boolean(cuerpo.titulo?.trim()),
        // ASIS atiende primero los casos que abren los solicitantes.
        asisAtiende: peticion.usuario!.rol === 'SOLICITANTE',
      },
      empresaDeLaSesion(peticion),
      peticion.usuario!.empresasDisponibles ?? [],
    );
  }

  @Get(':id/equipos')
  @CualquierPermiso('tickets.resolver')
  equipos(@Req() peticion: Request, @Param('id', ParseUUIDPipe) id: string, @Query('q') q?: string) {
    return this.tickets.equiposParaTicket(principalDe(peticion), id, typeof q === 'string' ? q : undefined);
  }

  @Post(':id/equipo')
  @CualquierPermiso('tickets.resolver')
  enlazarEquipo(@Req() peticion: Request, @Param('id', ParseUUIDPipe) id: string, @Body() cuerpo: EquipoTicketDto) {
    return this.tickets.enlazarEquipo(principalDe(peticion), id, cuerpo.equipoId);
  }

  @Post(':id/estado')
  @CualquierPermiso('tickets.resolver')
  estado(@Req() peticion: Request, @Param('id', ParseUUIDPipe) id: string, @Body() cuerpo: EstadoDto) {
    return this.tickets.cambiarEstado(principalDe(peticion), id, cuerpo.estado, cuerpo);
  }
}

/** Empresa de Esculapio con la que la persona abrió su sesión (si entró por Esculapio). */
function empresaDeLaSesion(peticion: Request) {
  const usuario = peticion.usuario!;
  return usuario.empresaCodigo
    ? {
        servidor: usuario.empresaServidor ?? null,
        cod: usuario.empresaCodigo,
        nombre: usuario.empresaNombre || usuario.empresaCodigo,
      }
    : null;
}

function principalDe(peticion: Request) {
  const usuario = peticion.usuario!;
  return {
    id: usuario.id,
    rol: usuario.rol as RolAcceso,
    sedeId: usuario.sedeId,
    niveles: usuario.niveles,
    externa: usuario.externa,
  };
}
