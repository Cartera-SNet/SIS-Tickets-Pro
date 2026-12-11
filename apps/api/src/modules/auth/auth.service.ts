import {
  HttpException,
  HttpStatus,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  forwardRef,
  NotFoundException,
  OnApplicationBootstrap,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import type { EmpresaEsculapio, EsculapioClient, GoogleAuthProvider, ServidorEsculapio } from '../../adapters/contratos';
import { ESCULAPIO, GOOGLE_AUTH } from '../../adapters/adaptadores.module';
import { ENTORNO } from '../../config/entorno.token';
import type { Entorno } from '../../config/entorno';
import { describirError, registrar } from '../../common/log/registro';
import { esNombrePersonaValido, nombreCompleto, normalizarNombre } from '@sis/shared';
import { normalizarNombresExistentes } from './nombres-existentes';
import { ColaService } from '../cola/cola.service';
import { PrismaService } from '../../prisma/prisma.service';
import { codigoSeis, crearPkce, hashToken, tokenOpaco } from './cripto';
import {
  celularEstaPermitido,
  datosPreauthEsculapio,
  empresaPermitida,
  evaluarIntento,
  mensajeCredenciales,
  POLITICA_REINTENTO,
  registrarFallo,
  servidoresAProbar,
  unirEmpresas,
  type EmpresaConServidor,
  type EstadoIntentos,
} from './reglas-acceso';

const PREAUTH_MS = 10 * 60 * 1000;
const CODIGO_MS = 10 * 60 * 1000;
const VERSION_DATOS = 'LEY-1581-2012';

@Injectable()
export class AuthService implements OnApplicationBootstrap {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Inject(ESCULAPIO) private readonly esculapio: EsculapioClient,
    @Inject(GOOGLE_AUTH) private readonly google: GoogleAuthProvider,
    @Inject(forwardRef(() => ColaService)) private readonly cola: ColaService,
    @Inject(ENTORNO) private readonly entorno: Entorno,
  ) {}

  /** Al arrancar: deja con mayúscula inicial los nombres que ya estaban guardados (repetible, no daña nada). */
  async onApplicationBootstrap(): Promise<void> {
    if (!process.env.DATABASE_URL) {
      return;
    }
    try {
      const cambiados = await normalizarNombresExistentes(this.prisma);
      if (cambiados > 0) {
        registrar('info', `Se corrigieron las mayúsculas de ${cambiados} nombre(s) de personas.`, {
          evento: 'nombres_normalizados',
          cambiados,
        });
      }
    } catch (error) {
      registrar('warn', 'No se pudieron revisar las mayúsculas de los nombres guardados. Se reintenta en el próximo arranque.', {
        evento: 'nombres_normalizados_fallo',
        causa: describirError(error),
      });
    }
  }

  async servidores(): Promise<{ id: string; descripcion: string; ip: string; puerto: number; usuario: string }[]> {
    return this.enBase(async () => {
      const lista = await this.esculapio.obtenerServidores();
      return lista
        .filter((servidor) => servidor.Descripcion?.trim())
        .map((servidor) => ({
          id: String(servidor.$id ?? ''),
          descripcion: servidor.Descripcion.trim(),
          ip: servidor.Ip_Conexion,
          puerto: Number(servidor.Puerto ?? 3306),
          usuario: servidor.Usuario ?? '',
        }));
    });
  }

  /** ¿Esta persona ya está registrada como administradora? Sirve para no pedirle el servidor. Limitado por IP. */
  async esAdministradorEsculapio(usuario: string, ip: string): Promise<{ administrador: boolean }> {
    return this.enBase(async () => {
      const estado = await this.leerIntentos(ip);
      if (!evaluarIntento(estado, Date.now()).permitido) {
        throw new HttpException(
          { code: 'rate_limited', message: 'Demasiados intentos. Espera un momento.' },
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
      const fila = await this.prisma.usuario.findFirst({
        where: {
          usuarioEsculapio: { equals: usuario.trim(), mode: 'insensitive' },
          rol: 'ADMINISTRADOR',
          estadoAprobacion: 'APROBADO',
          deletedAt: null,
        },
        select: { id: true },
      });
      return { administrador: Boolean(fila) };
    });
  }

  async conectarEsculapio(entrada: { servidor?: string; usuario: string; password: string; ip: string }) {
    return this.enBase(async () => {
      const ahora = Date.now();
      const estado = await this.leerIntentos(entrada.ip);
      if (!evaluarIntento(estado, ahora).permitido) {
        throw new HttpException(
          { code: 'rate_limited', message: 'Demasiados intentos. Espera un momento.' },
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
      const servidores = await this.esculapio.obtenerServidores();
      if (!entrada.servidor) {
        const admin = await this.buscarAdministrador(entrada.usuario);
        if (admin) {
          return this.conectarAdministrador(entrada, servidores, admin.servidorEsculapio, estado, ahora);
        }
      }
      let aProbar = servidores;
      if (entrada.servidor) {
        aProbar = servidores.filter((item) => item.Descripcion?.trim() === entrada.servidor);
        if (aProbar.length === 0) {
          throw new NotFoundException({ code: 'not_found', message: 'No se encontró el servidor.' });
        }
      } else {
        const conocidos = await this.prisma.usuario.findMany({
          where: { usuarioEsculapio: { equals: entrada.usuario, mode: 'insensitive' }, servidorEsculapio: { not: null }, deletedAt: null },
          select: { servidorEsculapio: true },
          distinct: ['servidorEsculapio'],
        });
        const nombres = servidoresAProbar(
          servidores.map((item) => item.Descripcion?.trim() ?? '').filter(Boolean),
          conocidos.map((fila) => fila.servidorEsculapio ?? ''),
        );
        aProbar = servidores.filter((item) => nombres.includes(item.Descripcion?.trim() ?? ''));
      }
      const resultados: { servidor: string; empresas: EmpresaEsculapio[] }[] = [];
      let falloDeConexion: unknown = null;
      let respondieron = 0;
      const inicio = Date.now();
      // Los servidores se consultan al mismo tiempo: tarda lo que tarde el más lento, no la suma de todos.
      const respuestas = await Promise.all(
        aProbar.map(async (servidor) => {
          const nombre = servidor.Descripcion.trim();
          const desde = Date.now();
          try {
            const empresas = await this.esculapio.obtenerEmpresas({
              ipConexion: servidor.Ip_Conexion,
              usuario: entrada.usuario,
              password: entrada.password,
              puerto: Number(servidor.Puerto ?? 3306),
            });
            return { nombre, empresas, ms: Date.now() - desde, error: null as unknown };
          } catch (error) {
            return { nombre, empresas: [] as EmpresaEsculapio[], ms: Date.now() - desde, error };
          }
        }),
      );
      for (const respuesta of respuestas) {
        if (respuesta.error) {
          falloDeConexion = respuesta.error;
          registrar('warn', 'Un servidor de Esculapio no respondió al intentar el ingreso.', {
            evento: 'esculapio_servidor_sin_respuesta',
            servidor: respuesta.nombre,
            causa: describirError(respuesta.error).mensaje,
            ms: respuesta.ms,
          });
          continue;
        }
        respondieron += 1;
        if (respuesta.empresas.length > 0) resultados.push({ servidor: respuesta.nombre, empresas: respuesta.empresas });
      }
      registrar('info', 'Consulta de ingreso a Esculapio terminada.', {
        evento: 'esculapio_ingreso',
        ruta: 'normal',
        servidores: respuestas.map((r) => ({ servidor: r.nombre, ms: r.ms, ok: !r.error })),
        ms: Date.now() - inicio,
      });
      if (resultados.length === 0) {
        // Si ninguno respondió, el problema no es la clave: se deja que el filtro de errores diga la causa real.
        if (respondieron === 0 && falloDeConexion) throw falloDeConexion;
        const paso = registrarFallo(estado, ahora);
        await this.guardarIntentos(entrada.ip, paso.siguiente);
        throw new UnauthorizedException({
          code: 'unauthenticated',
          message: mensajeCredenciales(paso.restantes),
        });
      }
      await this.prisma.intentoAcceso.deleteMany({ where: { ip: entrada.ip } });
      const empresas = unirEmpresas(resultados);
      const token = tokenOpaco();
      const datos = datosPreauthEsculapio({
        usuario: entrada.usuario,
        servidor: resultados[0]!.servidor,
        empresas,
      });
      await this.prisma.preautenticacion.create({
        data: {
          tokenHash: hashToken(token),
          metodo: 'ESCULAPIO',
          usuarioEsculapio: datos.usuarioEsculapio,
          servidorEsculapio: datos.servidorEsculapio,
          nombre: entrada.usuario,
          empresas: datos.empresas,
          expira: new Date(ahora + PREAUTH_MS),
        },
      });
      return { token, empresas };
    });
  }

  private buscarAdministrador(usuario: string) {
    return this.prisma.usuario.findFirst({
      where: {
        usuarioEsculapio: { equals: usuario.trim(), mode: 'insensitive' },
        rol: 'ADMINISTRADOR',
        estadoAprobacion: 'APROBADO',
        deletedAt: null,
      },
      orderBy: { createdAt: 'asc' },
    });
  }

  /**
   * Ingreso rápido de un administrador: solo se comprueba usuario y clave (sin pedir las empresas, que no usa).
   * Primero se prueba el servidor donde entró la última vez; si no sirve, los demás al mismo tiempo.
   */
  private async conectarAdministrador(
    entrada: { usuario: string; password: string; ip: string },
    servidores: ServidorEsculapio[],
    servidorGuardado: string | null,
    estado: Awaited<ReturnType<AuthService['leerIntentos']>>,
    ahora: number,
  ) {
    const inicio = Date.now();
    const medidas: { servidor: string; ms: number; ok: boolean }[] = [];
    let fallo: unknown = null;
    let respondieron = 0;
    const primeroValido = (lista: ServidorEsculapio[]) =>
      new Promise<string | null>((resolver) => {
        let pendientes = lista.length;
        if (pendientes === 0) return resolver(null);
        for (const servidor of lista) {
          const nombre = servidor.Descripcion.trim();
          const desde = Date.now();
          this.esculapio
            .validarUsuario({
              ipConexion: servidor.Ip_Conexion,
              usuario: entrada.usuario,
              password: entrada.password,
              puerto: Number(servidor.Puerto ?? 3306),
            })
            .then((valido) => {
              respondieron += 1;
              medidas.push({ servidor: nombre, ms: Date.now() - desde, ok: true });
              if (valido) resolver(nombre);
            })
            .catch((error: unknown) => {
              fallo = error;
              medidas.push({ servidor: nombre, ms: Date.now() - desde, ok: false });
              registrar('warn', 'Un servidor de Esculapio no respondió al intentar el ingreso.', {
                evento: 'esculapio_servidor_sin_respuesta',
                servidor: nombre,
                causa: describirError(error).mensaje,
                ms: Date.now() - desde,
              });
            })
            .finally(() => {
              pendientes -= 1;
              if (pendientes === 0) resolver(null);
            });
        }
      });
    const guardados = servidores.filter((servidor) => servidor.Descripcion?.trim() === servidorGuardado);
    const otros = servidores.filter((servidor) => servidor.Descripcion?.trim() !== servidorGuardado);
    let servidor = await primeroValido(guardados);
    if (!servidor) servidor = await primeroValido(otros);
    registrar('info', 'Consulta de ingreso a Esculapio terminada.', {
      evento: 'esculapio_ingreso',
      ruta: 'administrador',
      servidores: medidas,
      ms: Date.now() - inicio,
    });
    if (!servidor) {
      if (respondieron === 0 && fallo) throw fallo;
      const paso = registrarFallo(estado, ahora);
      await this.guardarIntentos(entrada.ip, paso.siguiente);
      throw new UnauthorizedException({ code: 'unauthenticated', message: mensajeCredenciales(paso.restantes) });
    }
    await this.prisma.intentoAcceso.deleteMany({ where: { ip: entrada.ip } });
    const token = tokenOpaco();
    const datos = datosPreauthEsculapio({ usuario: entrada.usuario, servidor, empresas: [] as EmpresaConServidor[] });
    await this.prisma.preautenticacion.create({
      data: {
        tokenHash: hashToken(token),
        metodo: 'ESCULAPIO',
        usuarioEsculapio: datos.usuarioEsculapio,
        servidorEsculapio: datos.servidorEsculapio,
        nombre: entrada.usuario,
        empresas: datos.empresas,
        expira: new Date(ahora + PREAUTH_MS),
      },
    });
    return { token, empresas: [] as EmpresaConServidor[], administrador: true };
  }

  async entrarEsculapio(entrada: { token: string; empresa?: string; servidor?: string; ip: string; userAgent: string }) {
    return this.enBase(async () => {
      if (!entrada.empresa) {
        return this.entrarAdministradorSinEmpresa(entrada.token, entrada.ip, entrada.userAgent);
      }
      const previa = await this.tomarPreauth(entrada.token, 'ESCULAPIO');
      const empresas = (previa.empresas ?? []) as EmpresaConServidor[];
      if (!empresaPermitida(empresas, entrada.empresa, entrada.servidor)) {
        throw new UnauthorizedException({
          code: 'unauthenticated',
          message: 'La empresa no corresponde a la validación.',
        });
      }
      const elegida = empresas.find((empresa) => empresa.cod === entrada.empresa && (!entrada.servidor || empresa.servidor === entrada.servidor));
      const nombreSede = elegida?.nombre?.trim() || elegida?.sede?.trim() || entrada.empresa;
      let sede = await this.prisma.sede.findFirst({
        where: {
          deletedAt: null,
          OR: [
            { codigoEsculapio: entrada.empresa },
            { nombre: { equals: nombreSede, mode: 'insensitive' } },
            ...(elegida?.sede?.trim() ? [{ nombre: { equals: elegida.sede.trim(), mode: 'insensitive' as const } }] : []),
          ],
        },
      });
      if (!sede) {
        sede = await this.prisma.sede.create({
          data: {
            nombre: nombreSede,
            codigoEsculapio: entrada.empresa,
          },
        });
      }
      const tieneUbicacion = await this.prisma.ubicacion.findFirst({
        where: { sedeId: sede.id, deletedAt: null },
        select: { id: true },
      });
      if (!tieneUbicacion) {
        await this.prisma.ubicacion.create({
          data: {
            sedeId: sede.id,
            nombre: 'General',
          },
        });
      }
      const usuario = await this.buscarOCrearEsculapio({
        usuario: previa.usuarioEsculapio ?? '',
        servidor: elegida?.servidor ?? previa.servidorEsculapio ?? '',
        nombre: previa.nombre ?? previa.usuarioEsculapio ?? 'Colaborador',
        sedeId: sede.id,
      });
      if (usuario.sedeId !== sede.id) {
        await this.prisma.usuario.update({ where: { id: usuario.id }, data: { sedeId: sede.id } });
      }
      return this.abrirSesion(usuario.id, 'ESCULAPIO', entrada.empresa, sede.id, entrada.ip, entrada.userAgent);
    });
  }

  /** Un administrador aprobado entra sin elegir empresa: ve todas las sedes y conserva la suya. */
  private async entrarAdministradorSinEmpresa(token: string, ip: string, userAgent: string) {
    // Se mira sin gastar la validación: si no es administrador, la persona aún puede elegir su empresa.
    const previa = await this.prisma.preautenticacion.findUnique({ where: { tokenHash: hashToken(token) } });
    if (!previa || previa.usado || previa.metodo !== 'ESCULAPIO' || previa.expira < new Date()) {
      throw new UnauthorizedException({ code: 'unauthenticated', message: 'La validación venció. Vuelve a ingresar.' });
    }
    const usuarioEsculapio = previa.usuarioEsculapio ?? '';
    const admin = usuarioEsculapio ? await this.buscarAdministrador(usuarioEsculapio) : null;
    if (!admin) {
      throw new UnauthorizedException({ code: 'unauthenticated', message: 'Elige la empresa para continuar.' });
    }
    await this.tomarPreauth(token, 'ESCULAPIO');
    if (previa.servidorEsculapio && admin.servidorEsculapio !== previa.servidorEsculapio) {
      // Queda guardado el servidor donde sí sirvió la clave, para que la próxima vez sea más rápido.
      await this.prisma.usuario.update({ where: { id: admin.id }, data: { servidorEsculapio: previa.servidorEsculapio } });
    }
    return this.abrirSesion(admin.id, 'ESCULAPIO', null, admin.sedeId, ip, userAgent);
  }

  /** El ingreso con Google está apagado por defecto (GOOGLE_AUTH_ACTIVO). */
  private exigirGoogleActivo(): void {
    if (!this.entorno.googleActivo) {
      throw new NotFoundException({ code: 'not_found', message: 'El ingreso con Google no está disponible por ahora.' });
    }
  }

  opciones(): { google: boolean } {
    return { google: this.entorno.googleActivo };
  }

  async iniciarGoogle() {
    this.exigirGoogleActivo();
    return this.enBase(async () => {
      const { verifier, challenge } = crearPkce();
      const state = tokenOpaco();
      await this.prisma.preautenticacion.create({
        data: {
          tokenHash: hashToken(state),
          metodo: 'GOOGLE',
          state,
          codeVerifier: verifier,
          empresas: [],
          expira: new Date(Date.now() + PREAUTH_MS),
        },
      });
      return {
        state,
        url: this.google.urlAutorizacion(state, challenge),
        modo: this.entorno.googleAuthMode,
      };
    });
  }

  async callbackGoogle(state: string, codigo?: string) {
    this.exigirGoogleActivo();
    return this.enBase(async () => {
      const previa = await this.prisma.preautenticacion.findFirst({
        where: { state, usado: false, metodo: 'GOOGLE', correoGoogle: null, expira: { gt: new Date() } },
      });
      if (!previa) {
        throw new UnauthorizedException({ code: 'unauthenticated', message: 'El ingreso con Google venció. Intenta de nuevo.' });
      }
      let persona: { correo: string; nombre: string | null };
      try {
        persona = await this.google.intercambiarCodigo(codigo, previa.codeVerifier ?? '');
      } catch (error) {
        registrar('warn', 'Google no confirmó el ingreso. Revisa GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET y que GOOGLE_REDIRECT_URI sea idéntica a la registrada en Google Cloud.', {
          evento: 'google_ingreso_fallido',
          causa: describirError(error).mensaje,
        });
        throw new UnauthorizedException({
          code: 'unauthenticated',
          message: 'No pudimos confirmar tu cuenta de Google. Intenta de nuevo o ingresa con tu usuario de Esculapio.',
        });
      }
      await this.prisma.preautenticacion.update({
        where: { id: previa.id },
        data: { correoGoogle: persona.correo, nombre: persona.nombre ?? persona.correo },
      });
      return { token: state, correo: persona.correo, nombre: persona.nombre ?? persona.correo };
    });
  }

  async completarGoogle(entrada: {
    token: string;
    sedeId: string;
    areaId: string;
    correoNotificaciones: string;
    ip: string;
    userAgent: string;
  }) {
    this.exigirGoogleActivo();
    return this.enBase(async () => {
      const previa = await this.tomarPreauth(entrada.token, 'GOOGLE');
      if (!previa.correoGoogle) {
        throw new UnauthorizedException({ code: 'unauthenticated', message: 'Falta confirmar el correo de Gmail.' });
      }
      const requiere = await this.gmailRequiereAprobacion();
      const existente = await this.prisma.usuario.findUnique({ where: { correoGoogle: previa.correoGoogle } });
      const usuario =
        existente ??
        (await this.prisma.usuario.create({
          data: {
            nombre: normalizarNombre(previa.nombre ?? 'Colaborador'),
            correoGoogle: previa.correoGoogle,
            correoNotificaciones: entrada.correoNotificaciones,
            rol: 'SOLICITANTE',
            estadoAprobacion: requiere ? 'PENDIENTE' : 'APROBADO',
            tipoPersonalId: await this.tipoPorDefecto(),
            sedeId: entrada.sedeId,
            areaId: entrada.areaId,
          },
        }));
      return this.abrirSesion(usuario.id, 'GOOGLE', null, entrada.sedeId, entrada.ip, entrada.userAgent);
    });
  }

  async entrarDev(usuarioId: string, ip: string, userAgent: string) {
    if (this.entorno.authMode !== 'dev') {
      throw new NotFoundException({ code: 'not_found', message: 'No se encontró el recurso.' });
    }
    return this.enBase(async () => {
      const usuario = await this.prisma.usuario.findFirst({ where: { id: usuarioId, deletedAt: null, activo: true } });
      if (!usuario) {
        throw new NotFoundException({ code: 'not_found', message: 'No se encontró el usuario de prueba.' });
      }
      return this.abrirSesion(usuario.id, 'DEV', null, usuario.sedeId, ip, userAgent);
    });
  }

  async listarDev() {
    if (this.entorno.authMode !== 'dev') {
      throw new NotFoundException({ code: 'not_found', message: 'No se encontró el recurso.' });
    }
    return this.enBase(async () => {
      const filas = await this.prisma.usuario.findMany({
        where: { deletedAt: null, activo: true },
        select: { id: true, nombre: true, rol: true, correoGoogle: true, usuarioEsculapio: true },
        orderBy: { nombre: 'asc' },
        take: 40,
      });
      const correos = new Set(
        filas.map((fila) => fila.correoGoogle?.toLowerCase()).filter((correo): correo is string => Boolean(correo)),
      );
      return filas
        .filter((fila) => {
          if (fila.correoGoogle) {
            return true;
          }
          const alias = (fila.usuarioEsculapio ?? fila.nombre).toLowerCase().replace(/^mailto:/, '');
          return !correos.has(alias);
        })
        .slice(0, 20)
        .map(({ id, nombre, rol }) => ({ id, nombre, rol }));
    });
  }

  async resolver(token: string | null) {
    if (!token) {
      return null;
    }
    return this.enBase(async () => {
      const sesion = await this.prisma.sesion.findUnique({
        where: { tokenHash: hashToken(token) },
        include: {
          usuario: {
            include: {
              sede: true,
              area: true,
              tipoPersonal: true,
              niveles: true,
            },
          },
        },
      });
      if (!sesion || sesion.expira < new Date() || sesion.usuario.deletedAt || !sesion.usuario.activo) {
        return null;
      }
      const permisos = await this.prisma.rolPermiso.findMany({
        where: { rol: sesion.usuario.rol },
        select: { permiso: true },
      });
      const usuario = sesion.usuario;
      return {
        id: usuario.id,
        nombre: normalizarNombre(usuario.nombre),
        nombres: usuario.nombres,
        apellidos: usuario.apellidos,
        faltaNombre: !usuario.nombreConfirmado,
        rol: usuario.rol,
        sedeId: usuario.sedeId,
        sedeNombre: usuario.sede?.nombre ?? null,
        areaId: usuario.areaId,
        niveles: usuario.niveles.map((nivel) => nivel.nivel),
        estadoAprobacion: usuario.estadoAprobacion,
        permisos: permisos.map((fila) => fila.permiso),
        celularVerificado: usuario.celularVerificado,
        correoNotificaciones: usuario.correoNotificaciones,
        ubicacionHabitualId: usuario.ubicacionHabitualId,
        celularPermitido: celularEstaPermitido(
          usuario.tipoPersonal.celularPermitido,
          usuario.area?.celularPermitido ?? null,
        ),
        metodo: sesion.metodoAuth,
        faltaPerfil: false,
      };
    });
  }

  async salir(token: string | null) {
    if (!token) {
      return;
    }
    await this.enBase(() => this.prisma.sesion.deleteMany({ where: { tokenHash: hashToken(token) } }));
  }

  async guardarPerfil(
    usuarioId: string,
    entrada: { correoNotificaciones: string; ubicacionHabitualId: string; celular?: string; autorizaDatos?: boolean },
  ) {
    return this.enBase(async () => {
      const usuario = await this.prisma.usuario.findUniqueOrThrow({
        where: { id: usuarioId },
        include: { area: true, tipoPersonal: true },
      });
      await this.prisma.usuario.update({
        where: { id: usuarioId },
        data: {
          correoNotificaciones: entrada.correoNotificaciones,
          ubicacionHabitualId: entrada.ubicacionHabitualId,
          consentimientoDatosVersion: VERSION_DATOS,
          consentimientoDatosFecha: new Date(),
        },
      });
      if (!entrada.celular) {
        return { requiereCodigo: false as const };
      }
      if (!celularEstaPermitido(usuario.tipoPersonal.celularPermitido, usuario.area?.celularPermitido ?? null)) {
        throw new HttpException(
          { code: 'forbidden', message: 'Tu área no tiene celular autorizado. Usa la web y el correo.' },
          HttpStatus.FORBIDDEN,
        );
      }
      if (!entrada.autorizaDatos) {
        throw new HttpException(
          { code: 'validation_error', message: 'Debes autorizar el tratamiento de datos para verificar el celular.' },
          HttpStatus.BAD_REQUEST,
        );
      }
      const codigo = codigoSeis();
      await this.prisma.codigoCelular.updateMany({ where: { usuarioId, usado: false }, data: { usado: true } });
      await this.prisma.codigoCelular.create({
        data: {
          usuarioId,
          celular: entrada.celular,
          hash: hashToken(codigo),
          expira: new Date(Date.now() + CODIGO_MS),
        },
      });
      const texto = `SIS: tu código de verificación es ${codigo}. Vence en 10 minutos.`;
      try {
        await this.cola.encolar('whatsapp', { destino: entrada.celular, texto }, POLITICA_REINTENTO);
      } catch (error) {
        if (this.entorno.whatsappMode === 'real') {
          throw error;
        }
      }
      return {
        requiereCodigo: true as const,
        codigoPrueba: this.entorno.whatsappMode === 'mock' ? codigo : undefined,
      };
    });
  }

  async confirmarCelular(usuarioId: string, codigo: string) {
    return this.enBase(async () => {
      const vigente = await this.prisma.codigoCelular.findFirst({
        where: { usuarioId, usado: false },
        orderBy: { expira: 'desc' },
      });
      if (!vigente || vigente.expira < new Date() || vigente.intentos >= 5) {
        throw new UnauthorizedException({ code: 'unauthenticated', message: 'El código venció. Pide uno nuevo.' });
      }
      if (vigente.hash !== hashToken(codigo)) {
        await this.prisma.codigoCelular.update({ where: { id: vigente.id }, data: { intentos: { increment: 1 } } });
        throw new UnauthorizedException({ code: 'unauthenticated', message: 'El código no coincide.' });
      }
      await this.prisma.codigoCelular.update({ where: { id: vigente.id }, data: { usado: true } });
      await this.prisma.usuario.update({
        where: { id: usuarioId },
        data: {
          celular: vigente.celular,
          celularVerificado: true,
          autorizacionWhatsapp: true,
          autorizacionWhatsappVersion: VERSION_DATOS,
        },
      });
      return { celularVerificado: true };
    });
  }

  /** Primer ingreso: la persona escribe su nombre completo (nombres y apellidos, ambos obligatorios). */
  async guardarNombre(usuarioId: string, entrada: { nombres: string; apellidos: string }) {
    if (!esNombrePersonaValido(entrada.nombres) || !esNombrePersonaValido(entrada.apellidos)) {
      throw new HttpException(
        {
          code: 'validation_error',
          message: 'Escribe tu nombre y tu apellido, solo con letras.',
        },
        HttpStatus.BAD_REQUEST,
      );
    }
    const nombres = normalizarNombre(entrada.nombres);
    const apellidos = normalizarNombre(entrada.apellidos);
    return this.enBase(async () => {
      await this.prisma.usuario.update({
        where: { id: usuarioId },
        data: { nombres, apellidos, nombre: nombreCompleto(nombres, apellidos), nombreConfirmado: true },
      });
      return { nombre: nombreCompleto(nombres, apellidos), nombres, apellidos, faltaNombre: false };
    });
  }

  async catalogo() {
    return this.enBase(async () => {
      const [sedes, areas, ubicaciones] = await Promise.all([
        this.prisma.sede.findMany({ where: { deletedAt: null, activo: true }, select: { id: true, nombre: true }, take: 100 }),
        this.prisma.area.findMany({
          where: { deletedAt: null, activo: true },
          select: { id: true, nombre: true, sedeId: true, celularPermitido: true },
          take: 200,
        }),
        this.prisma.ubicacion.findMany({
          where: { deletedAt: null, activo: true },
          select: { id: true, nombre: true, sedeId: true, piso: true },
          take: 300,
        }),
      ]);
      return { sedes, areas, ubicaciones };
    });
  }

  async cambiarAprobacion(usuarioId: string, estado: 'APROBADO' | 'RECHAZADO') {
    return this.enBase(() =>
      this.prisma.usuario.update({
        where: { id: usuarioId },
        data: { estadoAprobacion: estado },
        select: { id: true, estadoAprobacion: true },
      }),
    );
  }

  private async abrirSesion(
    usuarioId: string,
    metodo: 'ESCULAPIO' | 'GOOGLE' | 'DEV',
    empresaCodigo: string | null,
    sedeId: string | null,
    ip: string,
    userAgent: string,
  ) {
    const token = tokenOpaco();
    const csrf = tokenOpaco();
    const expira = new Date(Date.now() + this.entorno.sessionTtlHours * 60 * 60 * 1000);
    await this.prisma.sesion.create({
      data: {
        usuarioId,
        tokenHash: hashToken(token),
        metodoAuth: metodo,
        empresaCodigo,
        sedeId,
        expira,
        ip,
        userAgent,
      },
    });
    return { token, csrf };
  }

  private async tomarPreauth(token: string, metodo: 'ESCULAPIO' | 'GOOGLE') {
    const previa = await this.prisma.preautenticacion.findUnique({ where: { tokenHash: hashToken(token) } });
    if (!previa || previa.usado || previa.metodo !== metodo || previa.expira < new Date()) {
      throw new UnauthorizedException({ code: 'unauthenticated', message: 'La validación venció. Vuelve a ingresar.' });
    }
    await this.prisma.preautenticacion.update({ where: { id: previa.id }, data: { usado: true } });
    return previa;
  }

  private async buscarOCrearEsculapio(entrada: { usuario: string; servidor: string; nombre: string; sedeId: string | null }) {
    const correo = entrada.usuario.trim().toLowerCase().replace(/^mailto:/, '');
    const porCorreo = correo.includes('@')
      ? await this.prisma.usuario.findFirst({
          where: {
            deletedAt: null,
            OR: [
              { correoGoogle: { equals: correo, mode: 'insensitive' } },
              { correoNotificaciones: { equals: correo, mode: 'insensitive' } },
            ],
          },
        })
      : null;
    if (porCorreo) {
      return porCorreo;
    }
    const alias = entrada.usuario.trim();
    // Un usuario existe una sola vez (sin importar mayúsculas ni servidor): si ya está, se carga ese mismo registro.
    const existente = await this.buscarPorUsuarioEsculapio(alias);
    if (existente) {
      return this.cargarExistente(existente, entrada);
    }
    try {
      return await this.prisma.usuario.create({
        data: {
          nombre: normalizarNombre(entrada.nombre),
          usuarioEsculapio: alias,
          servidorEsculapio: entrada.servidor,
          rol: 'SOLICITANTE',
          estadoAprobacion: 'APROBADO',
          tipoPersonalId: await this.tipoPorDefecto(),
          sedeId: entrada.sedeId,
        },
      });
    } catch (fallo) {
      // Dos ingresos al mismo tiempo: la base de datos rechaza el segundo y se usa el que ya quedó creado.
      if ((fallo as { code?: string }).code === 'P2002') {
        const creado = await this.buscarPorUsuarioEsculapio(alias);
        if (creado) return this.cargarExistente(creado, entrada);
      }
      throw fallo;
    }
  }

  private buscarPorUsuarioEsculapio(usuario: string) {
    return this.prisma.usuario.findFirst({
      where: { usuarioEsculapio: { equals: usuario.trim(), mode: 'insensitive' } },
      orderBy: { createdAt: 'asc' },
    });
  }

  private async cargarExistente(
    existente: NonNullable<Awaited<ReturnType<AuthService['buscarPorUsuarioEsculapio']>>>,
    entrada: { servidor: string; sedeId: string | null },
  ) {
    if (existente.deletedAt) {
      throw new ForbiddenException({
        code: 'forbidden',
        message: 'Este usuario está desactivado. Comunícate con el administrador.',
      });
    }
    const cambios: { servidorEsculapio?: string; sedeId?: string } = {};
    if (entrada.servidor && existente.servidorEsculapio !== entrada.servidor) cambios.servidorEsculapio = entrada.servidor;
    if (entrada.sedeId && existente.sedeId !== entrada.sedeId) cambios.sedeId = entrada.sedeId;
    return Object.keys(cambios).length ? this.prisma.usuario.update({ where: { id: existente.id }, data: cambios }) : existente;
  }

  private async tipoPorDefecto(): Promise<string> {
    const tipo = await this.prisma.tipoPersonal.findFirst({
      where: { deletedAt: null, activo: true },
      orderBy: { nombre: 'asc' },
    });
    if (!tipo) {
      throw new ServiceUnavailableException({
        code: 'internal_error',
        message: 'No hay tipos de personal configurados.',
      });
    }
    return tipo.id;
  }

  private async gmailRequiereAprobacion(): Promise<boolean> {
    const fila = await this.prisma.configuracion.findUnique({ where: { clave: 'gmail_requiere_aprobacion' } });
    return fila?.valor !== 'false';
  }

  private async leerIntentos(ip: string): Promise<EstadoIntentos | null> {
    const fila = await this.prisma.intentoAcceso.findUnique({ where: { ip } });
    if (!fila) {
      return null;
    }
    return {
      intentos: fila.intentos,
      primerIntento: fila.primerIntento.getTime(),
      bloqueadoHasta: fila.bloqueadoHasta?.getTime() ?? null,
    };
  }

  private async guardarIntentos(ip: string, estado: EstadoIntentos) {
    await this.prisma.intentoAcceso.upsert({
      where: { ip },
      create: {
        ip,
        intentos: estado.intentos,
        primerIntento: new Date(estado.primerIntento),
        bloqueadoHasta: estado.bloqueadoHasta ? new Date(estado.bloqueadoHasta) : null,
      },
      update: {
        intentos: estado.intentos,
        primerIntento: new Date(estado.primerIntento),
        bloqueadoHasta: estado.bloqueadoHasta ? new Date(estado.bloqueadoHasta) : null,
      },
    });
  }

  private async enBase<T>(accion: () => Promise<T>): Promise<T> {
    try {
      return await accion();
    } catch (error) {
      if (error instanceof HttpException) {
        throw error;
      }
      const texto = error instanceof Error ? error.message : '';
      if (/^(No se pudo consultar Esculapio|Esculapio )/.test(texto)) {
        // El motivo real (sin secretos) queda en el log; a la pantalla solo llega un mensaje útil.
        this.logger.warn(JSON.stringify({ msg: 'esculapio_no_disponible', detalle: texto.slice(0, 300) }));
        throw new ServiceUnavailableException({
          code: 'internal_error',
          message: 'No se pudo consultar Esculapio. Intenta de nuevo o ingresa con Gmail.',
        });
      }
      if (/Can't reach database|ECONNREFUSED|P1001|P2021|P2022/.test(texto)) {
        throw new ServiceUnavailableException({
          code: 'internal_error',
          message: 'La base de datos no está disponible.',
        });
      }
      throw error;
    }
  }
}
