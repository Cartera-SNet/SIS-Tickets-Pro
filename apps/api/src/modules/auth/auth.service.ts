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
import type { EmpresaEsculapio, EsculapioClient, GoogleAuthProvider } from '../../adapters/contratos';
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

  /** Lo registra el módulo de notificaciones para avisar a los administradores de un usuario nuevo. */
  alCrearUsuario?: (usuario: {
    id: string;
    nombre: string;
    usuarioEsculapio: string | null;
    sedeId: string | null;
  }) => void;

  /** Lo registra el módulo de notificaciones: una persona de empresa externa pidió un enlace nuevo. */
  alPedirEnlaceExterno?: (cuenta: { id: string; nombre: string; empresa: string | null }) => void;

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
      registrar(
        'warn',
        'No se pudieron revisar las mayúsculas de los nombres guardados. Se reintenta en el próximo arranque.',
        {
          evento: 'nombres_normalizados_fallo',
          causa: describirError(error),
        },
      );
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
      let aProbar = servidores;
      if (entrada.servidor) {
        aProbar = servidores.filter((item) => item.Descripcion?.trim() === entrada.servidor);
        if (aProbar.length === 0) {
          throw new NotFoundException({ code: 'not_found', message: 'No se encontró el servidor.' });
        }
      } else {
        const conocidos = await this.prisma.usuario.findMany({
          where: {
            usuarioEsculapio: { equals: entrada.usuario, mode: 'insensitive' },
            servidorEsculapio: { not: null },
            deletedAt: null,
          },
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
        if (respuesta.empresas.length > 0)
          resultados.push({ servidor: respuesta.nombre, empresas: respuesta.empresas });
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

  async entrarEsculapio(entrada: { token: string; empresa: string; servidor?: string; ip: string; userAgent: string }) {
    return this.enBase(async () => {
      const previa = await this.tomarPreauth(entrada.token, 'ESCULAPIO');
      const empresas = (previa.empresas ?? []) as EmpresaConServidor[];
      if (!empresaPermitida(empresas, entrada.empresa, entrada.servidor)) {
        throw new UnauthorizedException({
          code: 'unauthenticated',
          message: 'La empresa no corresponde a la validación.',
        });
      }
      const elegida = empresas.find(
        (empresa) => empresa.cod === entrada.empresa && (!entrada.servidor || empresa.servidor === entrada.servidor),
      );
      const nombreSede = elegida?.nombre?.trim() || elegida?.sede?.trim() || entrada.empresa;
      let sede = await this.prisma.sede.findFirst({
        where: {
          deletedAt: null,
          esExterna: false,
          OR: [
            { codigoEsculapio: entrada.empresa },
            { nombre: { equals: nombreSede, mode: 'insensitive' } },
            ...(elegida?.sede?.trim()
              ? [{ nombre: { equals: elegida.sede.trim(), mode: 'insensitive' as const } }]
              : []),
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

  /** El ingreso con Google está apagado por defecto (GOOGLE_AUTH_ACTIVO). */
  private exigirGoogleActivo(): void {
    if (!this.entorno.googleActivo) {
      throw new NotFoundException({
        code: 'not_found',
        message: 'El ingreso con Google no está disponible por ahora.',
      });
    }
  }

  opciones(): { google: boolean } {
    return { google: this.entorno.googleActivo };
  }

  async iniciarGoogle(correo: string, sedeId: string) {
    this.exigirGoogleActivo();
    return this.enBase(async () => {
      const correoLimpio = correo.trim().toLowerCase();
      this.validarCorreoGoogle(correoLimpio);
      const sede = await this.prisma.sede.findFirst({
        where: { id: sedeId, deletedAt: null, activo: true, esExterna: false },
        select: { id: true, nombre: true },
      });
      if (!sede) {
        throw new HttpException(
          { code: 'validation_error', message: 'Elige la empresa / sede a la que perteneces.' },
          HttpStatus.BAD_REQUEST,
        );
      }
      const autorizado = await this.correoGoogleAutorizado(correoLimpio);
      if (!autorizado) {
        throw new ForbiddenException({
          code: 'forbidden',
          message:
            'Este correo no está autorizado. Usa Esculapio o pide a un administrador que te habilite el acceso por correo.',
        });
      }
      const { verifier, challenge } = crearPkce();
      const state = tokenOpaco();
      await this.prisma.preautenticacion.create({
        data: {
          tokenHash: hashToken(state),
          metodo: 'GOOGLE',
          state,
          codeVerifier: verifier,
          empresas: { correoEsperado: correoLimpio, sedeId: sede.id, sedeNombre: sede.nombre },
          expira: new Date(Date.now() + PREAUTH_MS),
        },
      });
      return {
        state,
        url: this.google.urlAutorizacion(state, challenge, correoLimpio),
        modo: this.entorno.googleAuthMode,
      };
    });
  }

  async callbackGoogle(
    state: string,
    codigo: string | undefined,
    contexto: { ip: string; userAgent: string },
  ) {
    this.exigirGoogleActivo();
    return this.enBase(async () => {
      const previa = await this.prisma.preautenticacion.findFirst({
        where: { state, usado: false, metodo: 'GOOGLE', correoGoogle: null, expira: { gt: new Date() } },
      });
      if (!previa) {
        throw new UnauthorizedException({
          code: 'unauthenticated',
          message: 'El ingreso con Google venció. Intenta de nuevo.',
        });
      }
      const meta = metaGoogle(previa.empresas);
      let persona: { correo: string; nombre: string | null };
      try {
        persona = await this.google.intercambiarCodigo(codigo, previa.codeVerifier ?? '');
      } catch (error) {
        registrar(
          'warn',
          'Google no confirmó el ingreso. Revisa GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET y que GOOGLE_REDIRECT_URI sea idéntica a la registrada en Google Cloud.',
          {
            evento: 'google_ingreso_fallido',
            causa: describirError(error).mensaje,
          },
        );
        throw new UnauthorizedException({
          code: 'unauthenticated',
          message: 'No pudimos confirmar tu cuenta de Google. Intenta de nuevo o ingresa con tu usuario de Esculapio.',
        });
      }
      // En mock no hay cuenta real de Google: se usa el correo que la persona escribió.
      if (this.google.modo === 'mock' && meta.correoEsperado) {
        persona = { correo: meta.correoEsperado, nombre: persona.nombre ?? meta.correoEsperado };
      }
      const correoGoogle = persona.correo.trim().toLowerCase();
      if (meta.correoEsperado && correoGoogle !== meta.correoEsperado) {
        throw new ForbiddenException({
          code: 'forbidden',
          message: 'El correo de Google no coincide con el que escribiste. Intenta de nuevo.',
        });
      }
      await this.prisma.preautenticacion.update({
        where: { id: previa.id },
        data: { correoGoogle, nombre: persona.nombre ?? correoGoogle },
      });
      const existente = await this.prisma.usuario.findFirst({
        where: {
          deletedAt: null,
          activo: true,
          OR: [
            { correoGoogle: { equals: correoGoogle, mode: 'insensitive' } },
            { correoNotificaciones: { equals: correoGoogle, mode: 'insensitive' } },
          ],
        },
      });
      // Si ya tiene perfil (área), entra directo; si no, completa empresa/área en /acceso.
      if (existente?.areaId) {
        if (!existente.correoGoogle) {
          await this.prisma.usuario.update({
            where: { id: existente.id },
            data: { correoGoogle },
          });
        }
        if (meta.sedeId && existente.sedeId !== meta.sedeId) {
          await this.prisma.usuario.update({
            where: { id: existente.id },
            data: { sedeId: meta.sedeId },
          });
        }
        await this.prisma.preautenticacion.update({ where: { id: previa.id }, data: { usado: true } });
        const sedeSesion = meta.sedeId || existente.sedeId;
        const sesion = await this.abrirSesion(
          existente.id,
          'GOOGLE',
          null,
          sedeSesion,
          contexto.ip,
          contexto.userAgent,
        );
        return {
          token: state,
          correo: correoGoogle,
          nombre: persona.nombre ?? existente.nombre,
          sedeId: sedeSesion,
          sesion,
        };
      }
      return {
        token: state,
        correo: correoGoogle,
        nombre: persona.nombre ?? correoGoogle,
        sedeId: meta.sedeId,
        sesion: null,
      };
    });
  }

  async completarGoogle(entrada: {
    token: string;
    sedeId?: string;
    areaId: string;
    correoNotificaciones?: string;
    ip: string;
    userAgent: string;
  }) {
    this.exigirGoogleActivo();
    return this.enBase(async () => {
      const previa = await this.tomarPreauth(entrada.token, 'GOOGLE');
      if (!previa.correoGoogle) {
        throw new UnauthorizedException({ code: 'unauthenticated', message: 'Falta confirmar el correo de Gmail.' });
      }
      const meta = metaGoogle(previa.empresas);
      const sedeId = entrada.sedeId || meta.sedeId;
      if (!sedeId) {
        throw new HttpException(
          { code: 'validation_error', message: 'Elige la empresa / sede a la que perteneces.' },
          HttpStatus.BAD_REQUEST,
        );
      }
      const correoAvisos = (entrada.correoNotificaciones ?? previa.correoGoogle).trim().toLowerCase();
      const requiere = await this.gmailRequiereAprobacion();
      const existente = await this.prisma.usuario.findUnique({ where: { correoGoogle: previa.correoGoogle } });
      const usuario =
        existente ??
        (await this.prisma.usuario.create({
          data: {
            nombre: normalizarNombre(previa.nombre ?? 'Colaborador'),
            correoGoogle: previa.correoGoogle,
            correoNotificaciones: correoAvisos,
            rol: 'SOLICITANTE',
            estadoAprobacion: requiere ? 'PENDIENTE' : 'APROBADO',
            tipoPersonalId: await this.tipoPorDefecto(),
            sedeId,
            areaId: entrada.areaId,
          },
        }));
      if (existente && (existente.sedeId !== sedeId || existente.areaId !== entrada.areaId)) {
        await this.prisma.usuario.update({
          where: { id: existente.id },
          data: { sedeId, areaId: entrada.areaId, correoNotificaciones: correoAvisos },
        });
      }
      return this.abrirSesion(usuario.id, 'GOOGLE', null, sedeId, entrada.ip, entrada.userAgent);
    });
  }

  private validarCorreoGoogle(correo: string) {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo)) {
      throw new HttpException(
        { code: 'validation_error', message: 'Escribe un correo válido.' },
        HttpStatus.BAD_REQUEST,
      );
    }
    const dominio = correo.split('@')[1] ?? '';
    const permitidos = this.entorno.googleAllowedDomains;
    if (permitidos.length > 0 && !permitidos.includes(dominio)) {
      throw new ForbiddenException({
        code: 'forbidden',
        message: `Solo se permiten correos de: ${permitidos.map((d) => `@${d}`).join(', ')}.`,
      });
    }
  }

  /** Correo ya registrado, o dominio corporativo habilitado para el primer ingreso. */
  private async correoGoogleAutorizado(correo: string): Promise<boolean> {
    const existente = await this.prisma.usuario.findFirst({
      where: {
        deletedAt: null,
        activo: true,
        externa: false,
        OR: [
          { correoGoogle: { equals: correo, mode: 'insensitive' } },
          { correoNotificaciones: { equals: correo, mode: 'insensitive' } },
        ],
      },
      select: { id: true },
    });
    if (existente) return true;
    const dominio = correo.split('@')[1] ?? '';
    return this.entorno.googleAllowedDomains.includes(dominio);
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
        externa: usuario.externa,
        debeCambiarClave: usuario.debeCambiarClave,
        rol: usuario.rol,
        sedeId: usuario.sedeId,
        sedeNombre: usuario.sede?.nombre ?? null,
        sedeCodigo: usuario.sede?.codigoEsculapio ?? null,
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
        this.prisma.sede.findMany({
          where: { deletedAt: null, activo: true, esExterna: false },
          select: { id: true, nombre: true },
          take: 100,
        }),
        this.prisma.area.findMany({
          where: { deletedAt: null, activo: true, OR: [{ sedeId: null }, { sede: { esExterna: false } }] },
          select: { id: true, nombre: true, sedeId: true, celularPermitido: true },
          take: 200,
        }),
        this.prisma.ubicacion.findMany({
          where: { deletedAt: null, activo: true, sede: { esExterna: false } },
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

  async abrirSesion(
    usuarioId: string,
    metodo: 'ESCULAPIO' | 'GOOGLE' | 'DEV' | 'EXTERNA',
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

  private async buscarOCrearEsculapio(entrada: {
    usuario: string;
    servidor: string;
    nombre: string;
    sedeId: string | null;
  }) {
    const correo = entrada.usuario
      .trim()
      .toLowerCase()
      .replace(/^mailto:/, '');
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
      const creado = await this.prisma.usuario.create({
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
      try {
        this.alCrearUsuario?.({
          id: creado.id,
          nombre: creado.nombre,
          usuarioEsculapio: creado.usuarioEsculapio,
          sedeId: creado.sedeId,
        });
      } catch {
        // El aviso a los administradores nunca debe impedir el ingreso.
      }
      return creado;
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
    if (entrada.servidor && existente.servidorEsculapio !== entrada.servidor)
      cambios.servidorEsculapio = entrada.servidor;
    if (entrada.sedeId && existente.sedeId !== entrada.sedeId) cambios.sedeId = entrada.sedeId;
    return Object.keys(cambios).length
      ? this.prisma.usuario.update({ where: { id: existente.id }, data: cambios })
      : existente;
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

type MetaGoogle = { correoEsperado?: string; sedeId?: string; sedeNombre?: string };

function metaGoogle(empresas: unknown): MetaGoogle {
  if (!empresas || typeof empresas !== 'object' || Array.isArray(empresas)) return {};
  const fila = empresas as Record<string, unknown>;
  return {
    correoEsperado: typeof fila.correoEsperado === 'string' ? fila.correoEsperado.toLowerCase() : undefined,
    sedeId: typeof fila.sedeId === 'string' ? fila.sedeId : undefined,
    sedeNombre: typeof fila.sedeNombre === 'string' ? fila.sedeNombre : undefined,
  };
}
