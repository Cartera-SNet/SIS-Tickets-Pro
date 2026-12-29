import { IsBoolean, IsEmail, IsIn, IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';

export class ConectarEsculapioDto {
  /** Opcional: si no llega, el sistema busca solo en qué servidor está la persona. */
  @IsOptional()
  @IsString()
  @MaxLength(120)
  servidor?: string;

  @IsString()
  @MinLength(1)
  @MaxLength(80)
  usuario!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(200)
  password!: string;
}

export class LoginEsculapioDto {
  @IsString()
  @MinLength(10)
  token!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(40)
  empresa!: string;

  /** Servidor de la empresa elegida (cuando la persona tiene empresas en más de un servidor). */
  @IsOptional()
  @IsString()
  @MaxLength(120)
  servidor?: string;
}

export class IniciarGoogleDto {
  /** Opcional: sin correo, Google muestra su lista de cuentas para elegir. */
  @IsOptional()
  @IsEmail()
  correo?: string;
}

export class GoogleCallbackDto {
  @IsString()
  @MinLength(10)
  state!: string;

  /** Código que Google agrega al volver a la página; en modo de prueba no llega. */
  @IsOptional()
  @IsString()
  @MaxLength(2048)
  code?: string;
}

export class CompletarGoogleDto {
  @IsString()
  @MinLength(10)
  token!: string;

  @IsOptional()
  @IsUUID()
  sedeId?: string;

  @IsUUID()
  areaId!: string;

  /** Si no llega, se usa el correo de Google confirmado. */
  @IsOptional()
  @IsEmail()
  correoNotificaciones?: string;
}

export class DevLoginDto {
  @IsUUID()
  usuarioId!: string;
}

export class PerfilDto {
  /** Solo se acepta si es el mismo correo que ya tiene la cuenta. */
  @IsOptional()
  @IsEmail()
  correoNotificaciones?: string;

  @IsUUID()
  ubicacionHabitualId!: string;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  celular?: string;

  @IsOptional()
  @IsBoolean()
  autorizaDatos?: boolean;
}

export class ConfirmarCelularDto {
  @IsString()
  @MinLength(6)
  @MaxLength(6)
  codigo!: string;
}

export class AprobarDto {
  @IsIn(['APROBADO', 'RECHAZADO'])
  estado!: 'APROBADO' | 'RECHAZADO';
}

export class NombreDto {
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  nombres!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(80)
  apellidos!: string;
}
