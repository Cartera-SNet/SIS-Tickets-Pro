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
import { esNombrePersonaValido, nombreCompleto, normalizarNombre, permisosSegunOrigen } from '@sis/shared';
import { liberarCasosDe, type AvisoCasosLiberados } from './liberar-casos';
import { normalizarNombresExistentes } from './nombres-existentes';
import { sincronizarPermisos } from './sincronizar-permisos';
import { esSuperAdministrador, sincronizarSuperAdministradores } from './super-admin';
import { alcanceDeAdministrador, type EmpresaCod } from './alcance-empresa';
import { ColaService } from '../cola/cola.service';
import { sedeDeEmpresa } from '../tickets/empresa-atencion';
import { PrismaService } from '../../prisma/prisma.service';
import { codigoSeis, crearPkce, hashToken, tokenOpaco } from './cripto';
import {
  filtrarEmpresas,
  MENSAJES_ACCESO,
  servidorPermitido,
  tieneLimites,
  type Asignaciones,
} from './accesos-esculapio';
import { dominioDeCorreo, esDominioPublico, MENSAJES_GOOGLE, motivoSinAcceso, type ReglaDominio } from './dominios';
import {
  celularEstaPermitido,
  datosPreauthEsculapio,
  ACTIVIDAD_CADA_MS,
  sesionPorInactividad,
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
    /** Sede de Esculapio con la que entró: decide a qué administrador se avisa. */
    empresa?: EmpresaCod;
    porAprobar?: boolean;
  }) => void;

  /** Lo registra el tiempo real para cortar las conexiones de una sesión cerrada. */
  alSalir?: (tokenHash: string) => void;

  /** Lo registra el módulo de notificaciones: una persona de empresa externa pidió un enlace nuevo. */
  /** Se llama cuando una persona deja sus casos abiertos sin responsable (baja o cambio de rol). */
  alLiberarCasos?: AvisoCasosLiberados;
  alPedirEnlaceExterno?: (cuenta: {
    id: string;
    nombre: string;
    empresa: string | null;
    sedeId: string | null;
  }) => void;

  /** Al arrancar: deja con mayúscula inicial los nombres que ya estaban guardados (repetible, no daña nada). */
  async onApplicationBootstrap(): Promise<void> {
    if (!process.env.DATABASE_URL) {
      return;
    }
    try {
      const agregados = await sincronizarPermisos(this.prisma);
      if (agregados > 0) {
        registrar('info', `Se agregaron ${agregados} permiso(s) nuevo(s) a los roles.`, {
          evento: 'permisos_sincronizados',
          agregados,
        });
      }
    } catch (error) {
      registrar(
        'warn',
        'No se pudieron sincronizar los permisos de los roles. Si falta un botón (por ejemplo, cancelar tickets), reinicia el servicio.',
        { evento: 'permisos_sincronizados_fallo', causa: describirError(error) },
      );
    }
    try {
      await sincronizarSuperAdministradores(this.prisma);
    } catch (error) {
      registrar('warn', 'No se pudo revisar la lista de super administradores. Se reintenta en el próximo arranque.', {
        evento: 'super_administradores_fallo',
        causa: describirError(error),
      });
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

  /**
   * Servidores del ingreso. Si ya se escribió el usuario y el administrador le definió servidores,
   * salen solo los suyos.
   */
  async servidores(
    usuario?: string,
  ): Promise<{ id: string; descripcion: string; ip: string; puerto: number; usuario: string }[]> {
    return this.enBase(async () => {
      const lista = await this.esculapio.obtenerServidores();
      const limites = usuario?.trim() ? await this.asignacionesDe(usuario) : null;
      return lista
        .filter((servidor) => servidor.Descripcion?.trim())
        .filter((servidor) => servidorPermitido(servidor.Descripcion.trim(), limites))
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
      const todosLosServidores = await this.esculapio.obtenerServidores();
      // Quien tiene servidores o empresas asignados solo entra a esos (administradores y externos, a todo).
      const limites = await this.asignacionesDe(entrada.usuario);
      const servidores = todosLosServidores.filter((item) =>
        servidorPermitido(item.Descripcion?.trim() ?? '', limites),
      );
      let aProbar = servidores;
      if (entrada.servidor) {
        aProbar = servidores.filter((item) => item.Descripcion?.trim() === entrada.servidor);
        if (aProbar.length === 0) {
          const existe = todosLosServidores.some((item) => item.Descripcion?.trim() === entrada.servidor);
          if (existe) throw new ForbiddenException({ code: 'forbidden', message: MENSAJES_ACCESO.servidor });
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
      const todas = unirEmpresas(resultados);
      await this.guardarCatalogo(todas);
      const empresas = filtrarEmpresas(todas, limites);
      if (empresas.length === 0) {
        throw new ForbiddenException({ code: 'forbidden', message: MENSAJES_ACCESO.sinEmpresas });
      }
      const token = tokenOpaco();
      const datos = datosPreauthEsculapio({
        usuario: entrada.usuario,
        servidor: empresas[0]!.servidor,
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
      // Si el administrador cambió sus accesos mientras elegía, vale lo último.
      const limites = await this.asignacionesDe(previa.usuarioEsculapio ?? '');
      const empresas = filtrarEmpresas((previa.empresas ?? []) as EmpresaConServidor[], limites);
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
      const servidorElegido = elegida?.servidor ?? previa.servidorEsculapio ?? '';
      const sede = await this.sedeDelIngreso({
        servidor: servidorElegido,
        cod: entrada.empresa,
        nombre: nombreSede,
        sedeComercial: elegida?.sede,
      });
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
        servidor: servidorElegido,
        nombre: previa.nombre ?? previa.usuarioEsculapio ?? 'Colaborador',
        sedeId: sede.id,
        empresa: { servidor: servidorElegido, cod: entrada.empresa },
      });
      await this.anotarIngreso(usuario.id, { servidor: servidorElegido, cod: entrada.empresa });
      if (usuario.sedeId !== sede.id) {
        await this.prisma.usuario.update({ where: { id: usuario.id }, data: { sedeId: sede.id } });
      }
      // Las empresas que la persona tiene en ese servidor, para que al crear un ticket pueda elegir para cuál.
      const delServidor = empresas
        .filter((empresa) => empresa.servidor === (elegida?.servidor ?? previa.servidorEsculapio))
        .map((empresa) => ({
          servidor: empresa.servidor,
          cod: empresa.cod,
          nombre: empresa.nombre?.trim() || empresa.sede?.trim() || empresa.cod,
        }));
      return this.abrirSesion(
        usuario.id,
        'ESCULAPIO',
        entrada.empresa,
        sede.id,
        entrada.ip,
        entrada.userAgent,
        delServidor,
      );
    });
  }

  /**
   * Servidores y empresas que el administrador le asignó a una persona de Esculapio.
   * Nulo = sin límites: aún no se le definió nada, o es administrador, o no la conocemos todavía.
   */
  private async asignacionesDe(usuarioEsculapio: string): Promise<Asignaciones | null> {
    const nombre = usuarioEsculapio.trim();
    if (!nombre) return null;
    const fila = await this.prisma.usuario.findFirst({
      where: { usuarioEsculapio: { equals: nombre, mode: 'insensitive' }, externa: false, deletedAt: null },
      select: {
        rol: true,
        servidoresAsignados: { select: { servidor: true } },
        empresasAsignadas: { select: { servidor: true, empresaCod: true } },
      },
    });
    if (!fila || fila.rol === 'ADMINISTRADOR') return null;
    const asignaciones: Asignaciones = {
      servidores: fila.servidoresAsignados.map((item) => item.servidor),
      empresas: fila.empresasAsignadas.map((item) => ({ servidor: item.servidor, cod: item.empresaCod })),
    };
    return tieneLimites(asignaciones) ? asignaciones : null;
  }

  /**
   * Empresa del sistema (sede) de la empresa de Esculapio elegida al ingresar. Se busca por servidor y código:
   * el código solo no alcanza («CM» es una empresa distinta en cada servidor). Si no existe, se crea.
   */
  private async sedeDelIngreso(empresa: {
    servidor: string;
    cod: string;
    nombre: string;
    sedeComercial?: string | null;
  }): Promise<{ id: string }> {
    const donde = { servidor_cod: { servidor: empresa.servidor, cod: empresa.cod } };
    const [sedes, fila] = await Promise.all([
      this.prisma.sede.findMany({
        where: { deletedAt: null, esExterna: false },
        orderBy: { createdAt: 'asc' },
        select: { id: true, nombre: true, codigoEsculapio: true, esExterna: true },
      }),
      this.prisma.catalogoEmpresaEsculapio.findUnique({ where: donde, select: { sedeId: true } }),
    ]);
    const comercial = empresa.sedeComercial?.trim();
    const conocida =
      sedeDeEmpresa({ cod: empresa.cod, nombre: empresa.nombre, sedeId: fila?.sedeId }, sedes) ??
      (comercial ? sedeDeEmpresa({ cod: empresa.cod, nombre: comercial }, sedes) : null);
    const sede = conocida
      ? { id: conocida }
      : await this.prisma.sede.create({
          data: { nombre: empresa.nombre, codigoEsculapio: empresa.cod },
          select: { id: true },
        });
    if (fila && fila.sedeId !== sede.id) {
      await this.prisma.catalogoEmpresaEsculapio.update({ where: donde, data: { sedeId: sede.id } });
    }
    return sede;
  }

  /** Recuerda con qué sedes ha entrado la persona: así la ve el administrador de cada una. */
  private async anotarIngreso(usuarioId: string, empresa: EmpresaCod): Promise<void> {
    if (!empresa.servidor) return;
    try {
      await this.prisma.usuarioEmpresaIngreso.upsert({
        where: { usuarioId_servidor_cod: { usuarioId, servidor: empresa.servidor, cod: empresa.cod } },
        update: { ultimo: new Date() },
        create: { usuarioId, servidor: empresa.servidor, cod: empresa.cod },
      });
    } catch (error) {
      registrar('warn', 'No se pudo anotar con qué sede entró la persona. Su administrador podría no verla.', {
        evento: 'ingreso_sede_fallo',
        usuario: usuarioId,
        causa: describirError(error).mensaje,
      });
    }
  }

  /** Guarda las empresas que Esculapio devolvió, para que el administrador las pueda elegir. */
  private async guardarCatalogo(empresas: EmpresaConServidor[]): Promise<void> {
    const validas = empresas.filter((empresa) => empresa.cod?.trim() && empresa.servidor?.trim());
    if (validas.length === 0) return;
    try {
      await this.prisma.$transaction(
        validas.map((empresa) =>
          this.prisma.catalogoEmpresaEsculapio.upsert({
            where: { servidor_cod: { servidor: empresa.servidor, cod: empresa.cod } },
            update: {
              nombre: empresa.nombre?.trim() || empresa.cod,
              // Si Esculapio no manda la sede, se conserva la de la lista oficial.
              sede: empresa.sede?.trim() || undefined,
              vistoEn: new Date(),
            },
            create: {
              servidor: empresa.servidor,
              cod: empresa.cod,
              nombre: empresa.nombre?.trim() || empresa.cod,
              sede: empresa.sede?.trim() || null,
            },
          }),
        ),
      );
    } catch (error) {
      // No debe impedir el ingreso: solo se avisa.
      registrar('warn', 'No se pudo guardar la lista de empresas de Esculapio.', {
        evento: 'catalogo_empresas_error',
        causa: describirError(error).mensaje,
      });
    }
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

  async iniciarGoogle(correo: string | undefined, ip: string) {
    this.exigirGoogleActivo();
    return this.enBase(async () => {
      const llave = `goo:${ip}`;
      const ahora = Date.now();
      const estado = await this.leerIntentos(llave);
      if (!evaluarIntento(estado, ahora).permitido) {
        throw new HttpException(
          { code: 'rate_limited', message: 'Demasiados intentos. Espera un momento.' },
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
      // El correo es opcional: sin él, Google muestra su lista de cuentas y se revisa el correo que elija la persona.
      const correoLimpio = correo?.trim().toLowerCase() ?? '';
      let sede: { id: string; nombre: string } | null = null;
      if (correoLimpio) {
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correoLimpio)) {
          throw new HttpException(
            { code: 'validation_error', message: 'Escribe un correo válido.' },
            HttpStatus.BAD_REQUEST,
          );
        }
        const regla = await this.reglaDeDominio(correoLimpio);
        if (!regla) {
          // Solo se cuentan los correos rechazados: quien prueba muchos dominios se bloquea un rato.
          await this.guardarIntentos(llave, registrarFallo(estado, ahora).siguiente);
          registrar('info', 'Ingreso con Google rechazado: el dominio del correo no está permitido.', {
            evento: 'google_dominio_rechazado',
            dominio: dominioDeCorreo(correoLimpio) || 'invalido',
          });
          throw new ForbiddenException({ code: 'forbidden', message: MENSAJES_GOOGLE.sinDominio });
        }
        if (!regla.externa) {
          throw new ForbiddenException({ code: 'forbidden', message: MENSAJES_GOOGLE.soloExternas });
        }
        await this.exigirCorreoCompatible(correoLimpio, regla);
        sede = regla.sedeId
          ? await this.prisma.sede.findFirst({ where: { id: regla.sedeId }, select: { id: true, nombre: true } })
          : null;
      }
      const { verifier, challenge } = crearPkce();
      const state = tokenOpaco();
      await this.prisma.preautenticacion.create({
        data: {
          tokenHash: hashToken(state),
          metodo: 'GOOGLE',
          state,
          codeVerifier: verifier,
          empresas: { correoEsperado: correoLimpio || undefined, sedeId: sede?.id, sedeNombre: sede?.nombre },
          expira: new Date(Date.now() + PREAUTH_MS),
        },
      });
      return {
        state,
        url: this.google.urlAutorizacion(state, challenge, correoLimpio || undefined),
        modo: this.entorno.googleAuthMode,
      };
    });
  }

  async callbackGoogle(state: string, codigo: string | undefined, contexto: { ip: string; userAgent: string }) {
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
      // En mock no hay cuenta real de Google: se usa el correo que la persona escribió, si lo hizo.
      if (this.google.modo === 'mock' && meta.correoEsperado) {
        persona = { correo: meta.correoEsperado, nombre: persona.nombre ?? meta.correoEsperado };
      }
      const correoGoogle = persona.correo.trim().toLowerCase();
      // Si escribió un correo, la cuenta que elija en Google debe ser esa; si no escribió nada, vale la que elija.
      if (meta.correoEsperado && correoGoogle !== meta.correoEsperado) {
        throw new ForbiddenException({
          code: 'forbidden',
          message: 'El correo de Google no coincide con el que escribiste. Intenta de nuevo.',
        });
      }
      // Se vuelve a revisar con el correo que confirmó Google: el dominio pudo quitarse mientras tanto.
      const regla = await this.reglaDeDominio(correoGoogle);
      if (!regla) {
        throw new ForbiddenException({ code: 'forbidden', message: MENSAJES_GOOGLE.sinDominio });
      }
      if (!regla.externa) {
        throw new ForbiddenException({ code: 'forbidden', message: MENSAJES_GOOGLE.soloExternas });
      }
      await this.exigirCorreoCompatible(correoGoogle, regla);
      await this.prisma.preautenticacion.update({
        where: { id: previa.id },
        data: { correoGoogle, nombre: persona.nombre ?? correoGoogle },
      });
      const existente = await this.cuentaDeGoogle(correoGoogle, { deletedAt: null, activo: true });
      if (existente) {
        if (!existente.externa || existente.sedeId !== regla.sedeId) {
          throw new ForbiddenException({ code: 'forbidden', message: MENSAJES_GOOGLE.otraEmpresa });
        }
        if (!existente.correoGoogle) {
          await this.prisma.usuario.update({ where: { id: existente.id }, data: { correoGoogle } });
        }
        // Una persona de empresa externa no tiene área: entra directo a su misma cuenta.
        await this.prisma.preautenticacion.update({ where: { id: previa.id }, data: { usado: true } });
        const sesion = await this.abrirSesion(
          existente.id,
          'GOOGLE',
          null,
          existente.sedeId,
          contexto.ip,
          contexto.userAgent,
        );
        return {
          token: state,
          correo: correoGoogle,
          nombre: persona.nombre ?? existente.nombre,
          sedeId: existente.sedeId,
          sesion,
        };
      } else if (regla.externa && regla.sedeId) {
        // Primera vez con el correo de una empresa externa: se crea su cuenta, sin elegir nada.
        const creado = await this.prisma.usuario.create({
          data: {
            nombre: normalizarNombre(persona.nombre ?? correoGoogle),
            correoGoogle,
            correoNotificaciones: correoGoogle,
            externa: true,
            rol: 'SOLICITANTE',
            estadoAprobacion: (await this.gmailRequiereAprobacion()) ? 'PENDIENTE' : 'APROBADO',
            tipoPersonalId: await this.tipoPorDefecto(),
            sedeId: regla.sedeId,
          },
        });
        await this.prisma.preautenticacion.update({ where: { id: previa.id }, data: { usado: true } });
        this.avisarUsuarioNuevo(creado);
        const sesion = await this.abrirSesion(
          creado.id,
          'GOOGLE',
          null,
          creado.sedeId,
          contexto.ip,
          contexto.userAgent,
        );
        return { token: state, correo: correoGoogle, nombre: creado.nombre, sedeId: creado.sedeId, sesion };
      }
      return {
        token: state,
        correo: correoGoogle,
        nombre: persona.nombre ?? correoGoogle,
        sedeId: regla.sedeId ?? undefined,
        sesion: null,
      };
    });
  }

  /**
   * Antes, las personas del grupo elegían su empresa y área tras entrar con Google. Ya no entran con Google
   * (usan su usuario de Esculapio), así que este paso se rechaza. Las externas no eligen nada.
   */
  async completarGoogle(_entrada: {
    token: string;
    sedeId?: string;
    areaId: string;
    correoNotificaciones?: string;
    ip: string;
    userAgent: string;
  }): Promise<{ token: string; csrf: string }> {
    this.exigirGoogleActivo();
    throw new ForbiddenException({ code: 'forbidden', message: MENSAJES_GOOGLE.soloExternas });
  }

  /** Empresa del dominio del correo; null si el dominio no está permitido (o su empresa está desactivada). */
  private async reglaDeDominio(correo: string): Promise<ReglaDominio | null> {
    const dominio = dominioDeCorreo(correo);
    if (!dominio || esDominioPublico(dominio)) return null;
    const fila = await this.prisma.dominioPermitido.findFirst({
      where: { dominio, activo: true, OR: [{ sedeId: null }, { sede: { activo: true, deletedAt: null } }] },
      select: { sedeId: true, sede: { select: { esExterna: true } } },
    });
    if (!fila) return null;
    return { sedeId: fila.sedeId, externa: fila.sede?.esExterna ?? false };
  }

  /** Una persona ya registrada con este correo debe estar activa y ser de la misma clase de empresa. */
  private async exigirCorreoCompatible(correo: string, regla: ReglaDominio): Promise<void> {
    const fila = await this.cuentaDeGoogle(correo);
    const motivo = motivoSinAcceso(
      fila
        ? {
            activo: fila.activo,
            deletedAt: fila.deletedAt,
            externa: fila.externa,
            sedeId: fila.sedeId,
            sedeActiva: !fila.sede || (fila.sede.activo && !fila.sede.deletedAt),
          }
        : null,
      regla,
    );
    if (motivo) {
      throw new ForbiddenException({ code: 'forbidden', message: MENSAJES_GOOGLE[motivo] });
    }
  }

  /**
   * Cuenta que corresponde a un correo de Google. Primero la que ya entró con ese correo; si no, una cuenta
   * que aún no tiene Google y cuyo correo registró el administrador (la persona no puede cambiarlo).
   */
  private async cuentaDeGoogle(correo: string, filtro: { deletedAt?: null; activo?: boolean } = {}) {
    const igual = { equals: correo, mode: 'insensitive' as const };
    const comun = {
      orderBy: [{ activo: 'desc' as const }, { createdAt: 'asc' as const }],
      include: { sede: { select: { activo: true, deletedAt: true } } },
    };
    const conGoogle = await this.prisma.usuario.findFirst({ where: { ...filtro, correoGoogle: igual }, ...comun });
    if (conGoogle) return conGoogle;
    return this.prisma.usuario.findFirst({
      where: { ...filtro, correoGoogle: null, correoNotificaciones: igual },
      ...comun,
    });
  }

  private avisarUsuarioNuevo(usuario: {
    id: string;
    nombre: string;
    usuarioEsculapio: string | null;
    sedeId: string | null;
    estadoAprobacion?: string;
  }) {
    try {
      this.alCrearUsuario?.({
        id: usuario.id,
        nombre: usuario.nombre,
        usuarioEsculapio: usuario.usuarioEsculapio,
        sedeId: usuario.sedeId,
        porAprobar: usuario.estadoAprobacion === 'PENDIENTE',
      });
    } catch {
      // El aviso a los administradores nunca debe impedir el ingreso.
    }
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

  async resolver(token: string | null, registrarActividad = true) {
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
              servidoresAsignados: { select: { servidor: true } },
              empresasAsignadas: { select: { servidor: true, empresaCod: true } },
            },
          },
        },
      });
      if (!sesion || sesion.expira < new Date() || sesion.usuario.deletedAt || !sesion.usuario.activo) {
        return null;
      }
      const ahora = Date.now();
      const quieta = ahora - sesion.ultimaActividad.getTime();
      if (sesionPorInactividad(sesion.usuario.rol, quieta)) {
        await this.prisma.sesion.deleteMany({ where: { id: sesion.id } });
        registrar('info', 'Sesión cerrada por 24 horas sin uso.', {
          evento: 'sesion_inactiva',
          usuario: sesion.usuarioId,
        });
        return null;
      }
      if (registrarActividad && quieta > ACTIVIDAD_CADA_MS) {
        // Se anota cada pocos minutos, no en cada petición.
        await this.prisma.sesion.update({ where: { id: sesion.id }, data: { ultimaActividad: new Date(ahora) } });
      }
      const permisos = await this.prisma.rolPermiso.findMany({
        where: { rol: sesion.usuario.rol },
        select: { permiso: true },
      });
      const usuario = sesion.usuario;
      const empresaElegida = await this.empresaDeLaSesion(sesion.empresaCodigo, usuario.servidorEsculapio);
      return {
        id: usuario.id,
        nombre: normalizarNombre(usuario.nombre),
        nombres: usuario.nombres,
        apellidos: usuario.apellidos,
        faltaNombre: !usuario.nombreConfirmado,
        externa: usuario.externa,
        superAdmin: usuario.superAdmin && !usuario.externa,
        // Se calcula en cada petición: si le quitan una sede, deja de verla aunque tenga la sesión abierta.
        alcance: await this.alcanceDe(usuario, empresaElegida?.cod ?? null),
        debeCambiarClave: usuario.debeCambiarClave,
        rol: usuario.rol,
        sedeId: usuario.sedeId,
        sedeNombre: usuario.sede?.nombre ?? null,
        // Se muestra la empresa con la que la persona entró (p. ej. CCSO), no el código guardado de la sede.
        sedeCodigo: empresaElegida?.cod ?? usuario.sede?.codigoEsculapio ?? null,
        empresaNombre: empresaElegida?.nombre ?? null,
        // Empresa de Esculapio con la que entró (p. ej. servidor «Campbell», código «CCSO»).
        empresaCodigo: empresaElegida?.cod ?? null,
        empresaServidor: usuario.servidorEsculapio ?? null,
        empresasDisponibles: leerEmpresasDisponibles(sesion.empresasEsculapio),
        areaId: usuario.areaId,
        niveles: usuario.niveles.map((nivel) => nivel.nivel),
        estadoAprobacion: usuario.estadoAprobacion,
        // Una persona de empresa externa no recibe configuración, usuarios, catálogos ni base de conocimiento.
        permisos: permisosSegunOrigen(
          permisos.map((fila) => fila.permiso),
          usuario.externa,
          usuario.superAdmin,
        ),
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

  /** Sedes que maneja un administrador del grupo (nulo = sin límite: super administrador u otro rol). */
  private async alcanceDe(
    usuario: Parameters<typeof alcanceDeAdministrador>[0] & { servidorEsculapio: string | null },
    cod: string | null,
  ): Promise<EmpresaCod[] | null> {
    const porServidor = Boolean(usuario.servidoresAsignados?.length && !usuario.empresasAsignadas?.length);
    const limitado = usuario.rol === 'ADMINISTRADOR' && !usuario.externa && !usuario.superAdmin;
    const catalogo =
      limitado && porServidor
        ? await this.prisma.catalogoEmpresaEsculapio.findMany({ select: { servidor: true, cod: true } })
        : [];
    return alcanceDeAdministrador(usuario, { servidor: usuario.servidorEsculapio, cod }, catalogo);
  }

  /** Empresa de Esculapio con la que se abrió la sesión (código y nombre tal como las dio el servidor). */
  private async empresaDeLaSesion(
    cod: string | null,
    servidor: string | null,
  ): Promise<{ cod: string; nombre: string } | null> {
    const codigo = cod?.trim();
    if (!codigo) return null;
    try {
      const filas = await this.prisma.catalogoEmpresaEsculapio.findMany({
        where: { cod: codigo },
        select: { servidor: true, nombre: true },
      });
      const fila = filas.find((item) => item.servidor === servidor) ?? filas[0];
      return { cod: codigo, nombre: fila?.nombre?.trim() || '' };
    } catch {
      return { cod: codigo, nombre: '' };
    }
  }

  async salir(token: string | null) {
    if (!token) {
      return;
    }
    const tokenHash = hashToken(token);
    await this.enBase(() => this.prisma.sesion.deleteMany({ where: { tokenHash } }));
    this.alSalir?.(tokenHash);
  }

  async guardarPerfil(
    usuarioId: string,
    entrada: { correoNotificaciones?: string; ubicacionHabitualId: string; celular?: string; autorizaDatos?: boolean },
  ) {
    return this.enBase(async () => {
      const usuario = await this.prisma.usuario.findUniqueOrThrow({
        where: { id: usuarioId },
        include: { area: true, tipoPersonal: true },
      });
      // El correo identifica la cuenta al ingresar: solo lo define el administrador.
      const pedido = entrada.correoNotificaciones?.trim().toLowerCase();
      if (pedido && pedido !== (usuario.correoNotificaciones ?? '').toLowerCase()) {
        throw new ForbiddenException({
          code: 'forbidden',
          message: 'El correo de tu cuenta no se puede cambiar aquí.',
        });
      }
      const ubicacion = usuario.sedeId
        ? await this.prisma.ubicacion.findFirst({
            where: { id: entrada.ubicacionHabitualId, sedeId: usuario.sedeId, deletedAt: null },
            select: { id: true },
          })
        : null;
      if (!ubicacion) {
        throw new HttpException(
          { code: 'validation_error', message: 'Esa ubicación no es de tu empresa.' },
          HttpStatus.BAD_REQUEST,
        );
      }
      await this.prisma.usuario.update({
        where: { id: usuarioId },
        data: {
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

  async cambiarAprobacion(usuarioId: string, estado: 'APROBADO' | 'RECHAZADO', actorId?: string) {
    if (actorId === usuarioId) {
      throw new ForbiddenException({ code: 'forbidden', message: 'No puedes cambiar tu propia cuenta.' });
    }
    return this.enBase(async () => {
      const previo = await this.prisma.usuario.findUnique({
        where: { id: usuarioId },
        select: { estadoAprobacion: true, rol: true, nombre: true, sedeId: true },
      });
      if (!previo) {
        throw new HttpException({ code: 'not_found', message: 'No se encontró a la persona.' }, HttpStatus.NOT_FOUND);
      }
      const actualizado = await this.prisma.usuario.update({
        where: { id: usuarioId },
        data: { estadoAprobacion: estado },
        select: { id: true, estadoAprobacion: true },
      });
      if (actorId) {
        await this.prisma.historial.create({
          data: {
            usuarioId: actorId,
            tipo: 'usuario',
            datosPrevios: { estadoAprobacion: previo.estadoAprobacion },
            datosNuevos: { usuarioId, estadoAprobacion: estado },
          },
        });
        if (estado === 'RECHAZADO' && previo.rol === 'TECNICO') {
          await liberarCasosDe(
            this.prisma,
            this.alLiberarCasos,
            { id: usuarioId, nombre: previo.nombre, sedeId: previo.sedeId },
            actorId,
          );
        }
      }
      return actualizado;
    });
  }

  async abrirSesion(
    usuarioId: string,
    metodo: 'ESCULAPIO' | 'GOOGLE' | 'DEV' | 'EXTERNA',
    empresaCodigo: string | null,
    sedeId: string | null,
    ip: string,
    userAgent: string,
    empresasDisponibles?: { servidor: string; cod: string; nombre: string }[],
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
        empresasEsculapio: empresasDisponibles?.length ? empresasDisponibles : undefined,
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
    empresa?: EmpresaCod;
  }) {
    const alias = entrada.usuario.trim();
    // Un usuario existe una sola vez (sin importar mayúsculas ni servidor): si ya está, se carga ese mismo registro.
    const existente = await this.buscarPorUsuarioEsculapio(alias);
    if (existente) {
      return this.cargarExistente(existente, entrada);
    }
    // Cuenta antigua del grupo que solo tenía su correo de Google confirmado: se le guarda el usuario de Esculapio.
    const correo = alias.toLowerCase().replace(/^mailto:/, '');
    const antigua = correo.includes('@')
      ? await this.prisma.usuario.findFirst({
          where: {
            externa: false,
            usuarioEsculapio: null,
            correoGoogle: { equals: correo, mode: 'insensitive' },
          },
        })
      : null;
    if (antigua) {
      const cargada = await this.cargarExistente(antigua, entrada);
      return this.prisma.usuario.update({ where: { id: cargada.id }, data: { usuarioEsculapio: alias } });
    }
    try {
      const creado = await this.prisma.usuario.create({
        data: {
          nombre: normalizarNombre(entrada.nombre),
          usuarioEsculapio: alias,
          servidorEsculapio: entrada.servidor,
          ...(esSuperAdministrador(alias)
            ? { rol: 'ADMINISTRADOR' as const, superAdmin: true, rolAsignadoEn: new Date() }
            : { rol: 'SOLICITANTE' as const }),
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
          empresa: entrada.empresa,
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

/** Las empresas de Esculapio guardadas en la sesión; ignora lo que no tenga la forma esperada. */
export function leerEmpresasDisponibles(valor: unknown): { servidor: string; cod: string; nombre: string }[] {
  if (!Array.isArray(valor)) return [];
  const lista: { servidor: string; cod: string; nombre: string }[] = [];
  for (const fila of valor) {
    if (!fila || typeof fila !== 'object') continue;
    const { servidor, cod, nombre } = fila as Record<string, unknown>;
    if (typeof cod !== 'string' || !cod.trim()) continue;
    lista.push({
      servidor: typeof servidor === 'string' ? servidor : '',
      cod,
      nombre: typeof nombre === 'string' && nombre.trim() ? nombre : cod,
    });
  }
  return lista;
}
