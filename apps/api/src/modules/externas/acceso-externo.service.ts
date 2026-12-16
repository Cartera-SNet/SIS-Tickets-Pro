import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { AuthService } from '../auth/auth.service';
import { hashToken } from '../auth/cripto';
import { evaluarIntento, mensajeCredenciales, registrarFallo, type EstadoIntentos } from '../auth/reglas-acceso';
import { errorDeClave, hashClave, verificarClave } from './clave';
import { DIAS_CLAVE_TEMPORAL } from './externas.service';

const MENSAJE_ENLACE = 'Este enlace ya no sirve. Pide uno nuevo a tu administrador.';

function mal(code: string, message: string, estado: HttpStatus): HttpException {
  return new HttpException({ code, message }, estado);
}

/** Ingreso de las personas de empresas externas: correo o usuario y clave propia (nunca pasa por Esculapio). */
@Injectable()
export class AccesoExternoService {
  private huellaFalsa: Promise<string> | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: AuthService,
  ) {}

  async entrar(entrada: { identificador: string; clave: string; ip: string; userAgent: string }) {
    const identificador = entrada.identificador.trim().toLowerCase();
    const llaves = [`ext:${entrada.ip}`, `extid:${identificador.slice(0, 80)}`];
    const ahora = Date.now();
    const estados = await Promise.all(llaves.map((llave) => this.leerIntentos(llave)));
    if (estados.some((estado) => !evaluarIntento(estado, ahora).permitido)) {
      throw mal('rate_limited', 'Demasiados intentos. Espera un momento.', HttpStatus.TOO_MANY_REQUESTS);
    }
    const cuenta = await this.buscarCuenta(identificador);
    // Se compara siempre contra una huella, exista o no la cuenta, para que no se note la diferencia.
    const huella = cuenta?.claveHash ?? (await this.huella());
    const correcta = await verificarClave(entrada.clave, huella);
    if (!cuenta || !cuenta.claveHash || !correcta) {
      let restantes = 5;
      for (let i = 0; i < llaves.length; i += 1) {
        const paso = registrarFallo(estados[i] ?? null, ahora);
        await this.guardarIntentos(llaves[i]!, paso.siguiente);
        if (i === 0) restantes = paso.restantes;
      }
      if (cuenta && restantes <= 0) {
        await this.prisma.historial.create({
          data: { usuarioId: cuenta.id, tipo: 'bloqueo_acceso', datosNuevos: { ip: entrada.ip } },
        });
      }
      throw mal(
        'unauthenticated',
        `${mensajeCredenciales(restantes).replace('Credenciales inválidas', 'Correo, usuario o clave incorrectos')}`,
        HttpStatus.UNAUTHORIZED,
      );
    }
    if (cuenta.debeCambiarClave && (await this.claveTemporalVencida(cuenta.id))) {
      throw mal(
        'unauthenticated',
        'Tu clave temporal venció. Pídele al administrador una nueva.',
        HttpStatus.UNAUTHORIZED,
      );
    }
    await this.prisma.intentoAcceso.deleteMany({ where: { ip: { in: llaves } } });
    const sesion = await this.auth.abrirSesion(
      cuenta.id,
      'EXTERNA',
      null,
      cuenta.sedeId,
      entrada.ip,
      entrada.userAgent,
    );
    return { sesion, debeCambiarClave: cuenta.debeCambiarClave };
  }

  /** Para la pantalla «Crear clave»: a quién pertenece el enlace (sin gastarlo). */
  async mirarInvitacion(token: string) {
    const invitacion = await this.invitacionVigente(token);
    return {
      nombre: invitacion.usuario.nombres?.trim() || invitacion.usuario.nombre,
      empresa: invitacion.usuario.sede?.nombre ?? '',
    };
  }

  async crearClave(entrada: { token: string; clave: string; ip: string; userAgent: string }) {
    const invitacion = await this.invitacionVigente(entrada.token);
    const error = errorDeClave(entrada.clave);
    if (error) throw mal('validation_error', error, HttpStatus.BAD_REQUEST);
    const huella = await hashClave(entrada.clave);
    // Se gasta el enlace primero: si dos personas lo usan a la vez, solo una lo logra.
    const gastado = await this.prisma.invitacionCuenta.updateMany({
      where: { id: invitacion.id, usadoEn: null },
      data: { usadoEn: new Date() },
    });
    if (gastado.count !== 1) throw mal('forbidden', MENSAJE_ENLACE, HttpStatus.GONE);
    await this.prisma.usuario.update({
      where: { id: invitacion.usuarioId },
      data: { claveHash: huella, debeCambiarClave: false },
    });
    return this.auth.abrirSesion(
      invitacion.usuarioId,
      'EXTERNA',
      null,
      invitacion.usuario.sedeId,
      entrada.ip,
      entrada.userAgent,
    );
  }

  async cambiarClave(usuarioId: string, actual: string, nueva: string) {
    const cuenta = await this.prisma.usuario.findFirst({
      where: { id: usuarioId, externa: true, deletedAt: null, activo: true },
      select: { claveHash: true },
    });
    if (!cuenta || !(await verificarClave(actual, cuenta.claveHash))) {
      throw mal('validation_error', 'La clave actual no es correcta.', HttpStatus.BAD_REQUEST);
    }
    const error = errorDeClave(nueva);
    if (error) throw mal('validation_error', error, HttpStatus.BAD_REQUEST);
    if (nueva === actual)
      throw mal('validation_error', 'La clave nueva debe ser distinta a la actual.', HttpStatus.BAD_REQUEST);
    await this.prisma.usuario.update({
      where: { id: usuarioId },
      data: { claveHash: await hashClave(nueva), debeCambiarClave: false },
    });
    return { ok: true };
  }

  /** «Olvidé mi clave»: siempre responde igual; si la cuenta existe, avisa a los administradores. */
  async olvide(identificador: string, ip: string) {
    const llave = `extolv:${ip}`;
    const ahora = Date.now();
    const estado = await this.leerIntentos(llave);
    if (!evaluarIntento(estado, ahora).permitido) {
      throw mal('rate_limited', 'Demasiados intentos. Espera un momento.', HttpStatus.TOO_MANY_REQUESTS);
    }
    await this.guardarIntentos(llave, registrarFallo(estado, ahora).siguiente);
    const cuenta = await this.buscarCuenta(identificador.trim().toLowerCase());
    if (cuenta) {
      this.auth.alPedirEnlaceExterno?.({
        id: cuenta.id,
        nombre: cuenta.nombre,
        empresa: cuenta.sede?.nombre ?? null,
        sedeId: cuenta.sede?.id ?? null,
      });
    }
    return { ok: true };
  }

  /** La clave temporal se entrega con fecha: si pasaron los días permitidos ya no sirve. */
  private async claveTemporalVencida(usuarioId: string): Promise<boolean> {
    const ultima = await this.prisma.historial.findFirst({
      where: { usuarioId, tipo: 'clave_temporal' },
      orderBy: { fecha: 'desc' },
      select: { fecha: true },
    });
    if (!ultima) return false;
    return Date.now() - ultima.fecha.getTime() > DIAS_CLAVE_TEMPORAL * 86_400_000;
  }

  private buscarCuenta(identificador: string) {
    if (!identificador) return Promise.resolve(null);
    return this.prisma.usuario.findFirst({
      where: {
        externa: true,
        deletedAt: null,
        activo: true,
        sede: { esExterna: true, activo: true, deletedAt: null },
        OR: [
          { usuarioLocal: { equals: identificador, mode: 'insensitive' } },
          { correoNotificaciones: { equals: identificador, mode: 'insensitive' } },
        ],
      },
      select: {
        id: true,
        nombre: true,
        sedeId: true,
        claveHash: true,
        debeCambiarClave: true,
        sede: { select: { id: true, nombre: true } },
      },
    });
  }

  private async invitacionVigente(token: string) {
    const invitacion = await this.prisma.invitacionCuenta.findUnique({
      where: { tokenHash: hashToken(token) },
      include: { usuario: { include: { sede: true } } },
    });
    const usuario = invitacion?.usuario;
    if (
      !invitacion ||
      invitacion.usadoEn ||
      invitacion.expira < new Date() ||
      !usuario ||
      !usuario.externa ||
      usuario.deletedAt ||
      !usuario.activo ||
      !usuario.sede?.activo
    ) {
      throw mal('forbidden', MENSAJE_ENLACE, HttpStatus.GONE);
    }
    return invitacion;
  }

  private huella(): Promise<string> {
    this.huellaFalsa ??= hashClave('clave-que-nadie-tiene-9');
    return this.huellaFalsa;
  }

  private async leerIntentos(llave: string): Promise<EstadoIntentos | null> {
    const fila = await this.prisma.intentoAcceso.findUnique({ where: { ip: llave } });
    if (!fila) return null;
    return {
      intentos: fila.intentos,
      primerIntento: fila.primerIntento.getTime(),
      bloqueadoHasta: fila.bloqueadoHasta?.getTime() ?? null,
    };
  }

  private async guardarIntentos(llave: string, estado: EstadoIntentos) {
    const datos = {
      intentos: estado.intentos,
      primerIntento: new Date(estado.primerIntento),
      bloqueadoHasta: estado.bloqueadoHasta ? new Date(estado.bloqueadoHasta) : null,
    };
    await this.prisma.intentoAcceso.upsert({ where: { ip: llave }, create: { ip: llave, ...datos }, update: datos });
  }
}
