import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query, Req, Res, UseGuards } from '@nestjs/common';
import { IsArray, IsBoolean, IsEmail, IsIn, IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';
import type { Request, Response } from 'express';
import { leerEntorno } from '../../config/entorno';
import { AprobarDto } from '../auth/auth.dto';
import { CualquierPermiso, PermisoGuard } from '../auth/permiso.guard';
import { ipCliente } from '../auth/reglas-acceso';
import { SesionGuard } from '../auth/sesion.guard';
import { AccesoExternoService } from './acceso-externo.service';
import { ExternasService, type ModoAcceso } from './externas.service';
import { MiEmpresaService } from './mi-empresa.service';

class EmpresaDto {
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  nombre!: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  nit?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  contacto?: string;
}

class EmpresaPatchDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  nombre?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  nit?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  contacto?: string;

  @IsOptional()
  @IsBoolean()
  activo?: boolean;
}

class CuentaDto {
  @IsUUID()
  empresaId!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(80)
  nombres!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(80)
  apellidos!: string;

  /** Correo o usuario: hace falta al menos uno de los dos (lo valida el servicio). */
  @IsOptional()
  @IsEmail()
  correo?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  usuario?: string;

  @IsIn(['ENLACE', 'CLAVE'])
  modo!: ModoAcceso;

  @IsOptional()
  @IsIn(['SOLICITANTE', 'TECNICO', 'ADMINISTRADOR'])
  rol?: 'SOLICITANTE' | 'TECNICO' | 'ADMINISTRADOR';

  @IsOptional()
  @IsArray()
  @IsIn(['N1', 'N2', 'N3'], { each: true })
  niveles?: string[];
}

class PersonaEmpresaDto {
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  nombres!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(80)
  apellidos!: string;

  /** Correo o usuario: hace falta al menos uno de los dos (lo valida el servicio). */
  @IsOptional()
  @IsEmail()
  correo?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  usuario?: string;

  @IsString()
  @MaxLength(20)
  rol!: string;

  @IsOptional()
  @IsArray()
  @IsIn(['N1', 'N2', 'N3'], { each: true })
  niveles?: string[];

  @IsIn(['ENLACE', 'CLAVE'])
  modo!: ModoAcceso;
}

class PersonaEmpresaCambioDto {
  @IsOptional()
  @IsString()
  @MaxLength(20)
  rol?: string;

  @IsOptional()
  @IsArray()
  @IsIn(['N1', 'N2', 'N3'], { each: true })
  niveles?: string[];

  @IsOptional()
  @IsBoolean()
  activo?: boolean;
}

class AccesoNuevoDto {
  @IsIn(['ENLACE', 'CLAVE'])
  modo!: ModoAcceso;
}

class EstadoDto {
  @IsBoolean()
  activo!: boolean;
}

class EntrarDto {
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  identificador!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(100)
  clave!: string;
}

class CrearClaveDto {
  @IsString()
  @MinLength(10)
  @MaxLength(100)
  token!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(100)
  clave!: string;
}

class OlvideDto {
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  identificador!: string;
}

class CambiarClaveDto {
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  actual!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(100)
  nueva!: string;
}

/** Administración de empresas externas y sus cuentas (solo quien administra usuarios). */
/**
 * El administrador de una empresa externa maneja las personas de SU empresa (solo solicitantes y técnicos).
 * Todo se limita a la empresa de quien hace la petición; nunca se recibe la empresa desde afuera.
 */
@Controller('api/mi-empresa')
@UseGuards(SesionGuard, PermisoGuard)
export class MiEmpresaController {
  constructor(private readonly miEmpresa: MiEmpresaService) {}

  @Get()
  @CualquierPermiso('usuarios.empresa')
  resumen(@Req() peticion: Request) {
    return this.miEmpresa.resumen(peticion.usuario!);
  }

  @Post('personas')
  @CualquierPermiso('usuarios.empresa')
  async crear(@Body() cuerpo: PersonaEmpresaDto, @Req() peticion: Request) {
    return conEnlace(await this.miEmpresa.crear(peticion.usuario!, cuerpo), peticion);
  }

  @Patch('personas/:id')
  @CualquierPermiso('usuarios.empresa')
  cambiar(@Param('id', ParseUUIDPipe) id: string, @Body() cuerpo: PersonaEmpresaCambioDto, @Req() peticion: Request) {
    return this.miEmpresa.cambiar(peticion.usuario!, id, cuerpo);
  }

  @Post('personas/:id/aprobacion')
  @CualquierPermiso('usuarios.empresa')
  aprobar(@Param('id', ParseUUIDPipe) id: string, @Body() cuerpo: AprobarDto, @Req() peticion: Request) {
    return this.miEmpresa.aprobar(peticion.usuario!, id, cuerpo.estado);
  }

  @Post('personas/:id/acceso')
  @CualquierPermiso('usuarios.empresa')
  async acceso(@Param('id', ParseUUIDPipe) id: string, @Body() cuerpo: AccesoNuevoDto, @Req() peticion: Request) {
    return conEnlace(await this.miEmpresa.accesoNuevo(peticion.usuario!, id, cuerpo.modo), peticion);
  }
}

@Controller('api/externas')
@UseGuards(SesionGuard, PermisoGuard)
export class ExternasController {
  constructor(private readonly externas: ExternasService) {}

  @Get('empresas')
  @CualquierPermiso('usuarios.administrar', 'catalogos.editar')
  empresas() {
    return this.externas.listarEmpresas();
  }

  @Post('empresas')
  @CualquierPermiso('catalogos.editar', 'usuarios.administrar')
  crearEmpresa(@Body() cuerpo: EmpresaDto) {
    return this.externas.crearEmpresa(cuerpo);
  }

  @Patch('empresas/:id')
  @CualquierPermiso('catalogos.editar', 'usuarios.administrar')
  editarEmpresa(@Param('id', ParseUUIDPipe) id: string, @Body() cuerpo: EmpresaPatchDto) {
    return this.externas.editarEmpresa(id, cuerpo);
  }

  @Get('cuentas')
  @CualquierPermiso('usuarios.administrar')
  cuentas(@Query('empresaId') empresaId?: string) {
    return this.externas.listarCuentas(empresaId && /^[0-9a-f-]{36}$/i.test(empresaId) ? empresaId : undefined);
  }

  @Post('cuentas')
  @CualquierPermiso('usuarios.administrar')
  async crearCuenta(@Body() cuerpo: CuentaDto, @Req() peticion: Request) {
    return conEnlace(await this.externas.crearCuenta(cuerpo), peticion);
  }

  @Post('cuentas/:id/acceso')
  @CualquierPermiso('usuarios.administrar')
  async accesoNuevo(@Param('id', ParseUUIDPipe) id: string, @Body() cuerpo: AccesoNuevoDto, @Req() peticion: Request) {
    return conEnlace(await this.externas.accesoNuevo(id, cuerpo.modo), peticion);
  }

  @Patch('cuentas/:id/estado')
  @CualquierPermiso('usuarios.administrar')
  estado(@Param('id', ParseUUIDPipe) id: string, @Body() cuerpo: EstadoDto, @Req() peticion: Request) {
    return this.externas.cambiarEstado(id, cuerpo.activo, peticion.usuario!.id);
  }
}

/** Pantallas públicas de las empresas externas: ingresar, crear la clave y pedir ayuda. */
@Controller('api/auth/externa')
export class AccesoExternoController {
  constructor(private readonly acceso: AccesoExternoService) {}

  @Post('login')
  async login(@Body() cuerpo: EntrarDto, @Req() peticion: Request, @Res({ passthrough: true }) respuesta: Response) {
    const { sesion, debeCambiarClave } = await this.acceso.entrar({
      ...cuerpo,
      ip: ipDe(peticion),
      userAgent: peticion.header('user-agent') ?? '',
    });
    ponerSesion(respuesta, sesion.token, sesion.csrf);
    return { autenticado: true, debeCambiarClave };
  }

  @Get('invitacion')
  invitacion(@Query('token') token?: string) {
    return this.acceso.mirarInvitacion(typeof token === 'string' ? token : '');
  }

  @Post('crear-clave')
  async crearClave(
    @Body() cuerpo: CrearClaveDto,
    @Req() peticion: Request,
    @Res({ passthrough: true }) respuesta: Response,
  ) {
    const sesion = await this.acceso.crearClave({
      ...cuerpo,
      ip: ipDe(peticion),
      userAgent: peticion.header('user-agent') ?? '',
    });
    ponerSesion(respuesta, sesion.token, sesion.csrf);
    return { autenticado: true };
  }

  @Post('olvide')
  olvide(@Body() cuerpo: OlvideDto, @Req() peticion: Request) {
    return this.acceso.olvide(cuerpo.identificador, ipDe(peticion));
  }

  @Post('cambiar-clave')
  @UseGuards(SesionGuard)
  cambiar(@Body() cuerpo: CambiarClaveDto, @Req() peticion: Request) {
    return this.acceso.cambiarClave(peticion.usuario!.id, cuerpo.actual, cuerpo.nueva);
  }
}

/** Arma el enlace completo con la dirección desde la que el administrador está usando la mesa. */
function conEnlace<T extends { modo: 'ENLACE' | 'CLAVE' }>(resultado: T, peticion: Request) {
  if (resultado.modo !== 'ENLACE') return resultado;
  const { token, ...resto } = resultado as T & { token: string };
  const origen = peticion.header('origin') || `https://${peticion.header('host') ?? 'localhost'}`;
  return { ...resto, enlace: `${origen.replace(/\/$/, '')}/crear-clave?token=${encodeURIComponent(token)}` };
}

function ipDe(peticion: Request): string {
  return ipCliente(peticion.ip, peticion.header('x-forwarded-for'), leerEntorno().trustedProxy);
}

function ponerSesion(respuesta: Response, token: string, csrf: string): void {
  const seguro = leerEntorno().nodeEnv === 'production';
  const maxAge = leerEntorno().sessionTtlHours * 60 * 60 * 1000;
  respuesta.cookie('sis_sesion', token, { httpOnly: true, sameSite: 'lax', secure: seguro, path: '/', maxAge });
  respuesta.cookie('sis_csrf', csrf, { httpOnly: false, sameSite: 'lax', secure: seguro, path: '/', maxAge });
}
