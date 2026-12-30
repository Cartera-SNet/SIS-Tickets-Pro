import { Inject, Injectable } from '@nestjs/common';
import type { LlmProvider, MensajeLlm } from '../../adapters/contratos';
import { LLM, OPCIONES_AGENTE, type OpcionesAgente } from '../../adapters/adaptadores.module';
import { describirError, registrar } from '../../common/log/registro';
import { PrismaService } from '../../prisma/prisma.service';
import { impactoDesdeTexto } from '../tickets/ans';
import { TicketsService } from '../tickets/tickets.service';
import {
  PROMPT_EXPERTO,
  imagenDesdeBytes,
  imagenValida,
  inicioDeDiaYMes,
  limpiarHistorial,
  pideAbrirCaso,
  type TurnoPrevio,
} from './agente-experto';
import { GUIA_DE_ATENCION, buscarTemas, textoDeConocimiento } from './conocimiento-ti';
import {
  clasificarConfianza,
  contieneDatoSensible,
  decidirTurno,
  esFueraDeSoporte,
  textoSinSecretos,
} from './agente-turno';

@Injectable()
export class AgenteService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tickets: TicketsService,
    @Inject(LLM) private readonly llm: LlmProvider,
    @Inject(OPCIONES_AGENTE) private readonly opciones: OpcionesAgente,
  ) {}

  /** Qué puede hacer el chat web según cómo esté configurado el servidor. */
  capacidades(): { ia: boolean; pantalla: boolean; foto: boolean } {
    const ia = this.llm.modo === 'real';
    return { ia, pantalla: ia && this.opciones.pantalla, foto: ia };
  }

  /**
   * Chat web. Sin modelo conectado se comporta como siempre (`atender`).
   * Con modelo, las reglas de privacidad, software y estado se aplican antes de consultarlo.
   */
  async conversarWeb(
    usuario: { id: string; rol: string },
    entrada: { texto: string; historial?: unknown; imagen?: string; crearCaso?: boolean },
  ): Promise<string> {
    const texto = entrada.texto.trim();
    if (!this.capacidades().ia) {
      if (entrada.imagen && texto.length < 2) {
        return 'Recibí la foto. Cuéntame qué falla del equipo o del programa. No envíes fotos donde se vean datos de pacientes.';
      }
      return texto.length < 2
        ? 'Cuéntame el problema del equipo o la red (sin datos de pacientes).'
        : this.atender(usuario.id, texto);
    }
    const historial = limpiarHistorial(entrada.historial);
    if (entrada.crearCaso || pideAbrirCaso(texto)) {
      return this.abrirCaso(usuario.id, historial, texto);
    }
    if (entrada.imagen && !imagenValida(entrada.imagen)) {
      return 'No pude leer la foto. Envíala en JPG o PNG, sin datos de pacientes.';
    }
    if (texto.length < 2 && !entrada.imagen) {
      return 'Cuéntame qué pasa con el equipo o la red (sin contraseñas ni datos de pacientes).';
    }
    // Datos sensibles y pedidos que no son soporte siguen las reglas de siempre, sin pasar por el modelo.
    if (contieneDatoSensible(texto) || esFueraDeSoporte(texto)) {
      return this.atender(usuario.id, texto);
    }
    return this.preguntarAlExperto(usuario, texto, historial, entrada.imagen);
  }

  private async preguntarAlExperto(
    usuario: { id: string; rol: string },
    texto: string,
    historial: TurnoPrevio[],
    imagen?: string,
  ): Promise<string> {
    if (await this.superoElTope()) {
      return 'El asistente llegó a su límite de consultas por ahora. Puedes abrir un caso con el botón «Abrir un caso».';
    }
    const articulo = texto.length > 1 ? await this.buscarPublicado(texto) : null;
    const quien =
      usuario.rol === 'SOLICITANTE'
        ? 'Quien escribe no es técnico: evita la jerga.'
        : 'Quien escribe es del equipo de TI: puedes ser técnico y dar comandos.';
    const sistema = [PROMPT_EXPERTO, GUIA_DE_ATENCION, quien];
    const apoyo = textoDeConocimiento(buscarTemas(texto), usuario.rol !== 'SOLICITANTE');
    if (apoyo) {
      sistema.push(apoyo);
    }
    if (articulo) {
      sistema.push(`Artículo publicado ${articulo.codigo}: ${articulo.titulo}. ${articulo.pasos}`);
    }
    const previos: MensajeLlm[] = historial
      .filter((turno) => turno.lado === 'agente' || !contieneDatoSensible(turno.texto))
      .map((turno) => ({
        role: turno.lado === 'usuario' ? 'user' : 'assistant',
        content: textoSinSecretos(turno.texto),
      }));
    const pregunta = textoSinSecretos(texto) || 'Mira la foto del fallo y dime qué pasa y qué hago.';
    const actual: MensajeLlm = {
      role: 'user',
      content: imagen
        ? [
            { type: 'text', text: pregunta },
            { type: 'image_url', image_url: { url: imagen } },
          ]
        : pregunta,
    };
    try {
      const salida = await this.llm.chat([{ role: 'system', content: sistema.join('\n\n') }, ...previos, actual], []);
      const respuesta = salida.content.trim();
      if (!respuesta) {
        throw new Error('El modelo respondió vacío.');
      }
      // No se guarda ni la imagen ni el texto: solo que hubo un turno.
      await this.prisma.conversacionIa.create({
        data: {
          usuarioId: usuario.id,
          decisiones: [{ tipo: 'experto', pantalla: Boolean(imagen), articulo: articulo?.codigo ?? null }],
          articuloId: articulo?.id,
        },
      });
      return respuesta;
    } catch (error) {
      registrar(
        'warn',
        'El asistente no pudo consultar el modelo de IA. Revisa LLM_BASE_URL, LLM_API_KEY, LLM_MODEL y el saldo de la cuenta.',
        {
          evento: 'agente_ia_sin_respuesta',
          usuario: usuario.id,
          conImagen: Boolean(imagen),
          causa: describirError(error).mensaje,
        },
      );
      return 'No pude consultar la inteligencia artificial en este momento. Intenta otra vez o usa «Abrir un caso» para que te atienda un técnico.';
    }
  }

  private async superoElTope(): Promise<boolean> {
    const filas = await this.prisma.configuracion.findMany({
      where: { clave: { in: ['tope_diario_agente', 'tope_mensual_agente'] } },
    });
    const tope = (clave: string, porDefecto: number) =>
      Number(filas.find((fila) => fila.clave === clave)?.valor ?? porDefecto);
    const { dia, mes } = inicioDeDiaYMes(new Date());
    const usados = (desde: Date) =>
      this.prisma.conversacionIa.count({
        where: { fecha: { gte: desde }, decisiones: { array_contains: [{ tipo: 'experto' }] } },
      });
    const [hoy, esteMes] = await Promise.all([usados(dia), usados(mes)]);
    return hoy >= tope('tope_diario_agente', 200) || esteMes >= tope('tope_mensual_agente', 4000);
  }

  private async abrirCaso(usuarioId: string, historial: TurnoPrevio[], texto: string): Promise<string> {
    const dicho = [...historial.filter((turno) => turno.lado === 'usuario').map((turno) => turno.texto), texto]
      .filter((frase) => frase.trim().length > 1 && !pideAbrirCaso(frase) && !contieneDatoSensible(frase))
      .map((frase) => textoSinSecretos(frase.trim()));
    const descripcion = [...new Set(dicho)].join('\n').slice(0, 2000);
    if (descripcion.length < 2) {
      return 'Antes de abrir el caso, cuéntame en una frase qué problema tienes.';
    }
    const numero = await this.crearDelUsuario(usuarioId, descripcion);
    await this.prisma.conversacionIa.create({
      data: { usuarioId, decisiones: [{ tipo: 'crear_ticket', numero }] },
    });
    return numero
      ? `Abrí el caso ${numero}. Un técnico continúa la atención.`
      : 'No pude abrir el caso desde aquí porque no tienes un puesto registrado. Créalo en «Nuevo ticket».';
  }

  /**
   * Foto que llega por WhatsApp. Con modelo, ASIS la mira. Sin modelo, pide que cuenten la falla.
   * Si el texto trae datos de pacientes, la foto no se envía.
   */
  async atenderFoto(
    usuario: { id: string; rol: string },
    textoOriginal: string,
    foto: { mime: string; datos: Buffer } | null,
  ): Promise<string> {
    const texto = textoOriginal.trim();
    if (contieneDatoSensible(texto) === 'privacidad') {
      return this.atender(usuario.id, texto);
    }
    const imagen = foto ? imagenDesdeBytes(foto.mime, foto.datos) : null;
    if (!imagen) {
      if (texto.length < 2) {
        return 'No pude leer la foto. Envíala de nuevo en JPG o PNG, o cuéntame qué falla del equipo.';
      }
      const resto = this.capacidades().ia
        ? await this.conversarWeb(usuario, { texto })
        : await this.atender(usuario.id, texto);
      return `No pude leer la foto. ${resto}`;
    }
    if (this.capacidades().ia) {
      return this.conversarWeb(usuario, { texto, imagen });
    }
    if (texto.length < 2) {
      return 'Recibí la foto. Cuéntame en una frase qué falla del equipo o del programa. No envíes fotos donde se vean datos de pacientes.';
    }
    return this.atender(usuario.id, texto);
  }

  async atender(usuarioId: string, textoOriginal: string): Promise<string> {
    const texto = textoSinSecretos(textoOriginal);
    const [umbralFila, intentosFila, redireccion] = await Promise.all([
      this.prisma.configuracion.findUnique({ where: { clave: 'umbral_confianza_agente' } }),
      this.prisma.configuracion.findUnique({ where: { clave: 'max_intentos_guiados' } }),
      this.prisma.configuracion.findUnique({ where: { clave: 'canal_redireccion_software' } }),
    ]);
    const umbral = Number(umbralFila?.valor ?? 0.7);
    const maxIntentos = Number(intentosFila?.valor ?? 2);
    const confianza = clasificarConfianza(texto);
    const articulo = await this.buscarPublicado(texto);
    const intentosGuia = await this.contarGuias(usuarioId);
    const yaEscalado = await this.tieneEscalado(usuarioId);
    const decision = decidirTurno({
      texto,
      esImagen: false,
      confianza,
      umbral,
      intentosGuia,
      maxIntentos,
      hayArticulo: Boolean(articulo),
      yaEscalado,
    });
    const respuesta = await this.ejecutar(usuarioId, texto, decision, articulo, redireccion?.valor);
    await this.prisma.conversacionIa.create({
      data: {
        usuarioId,
        decisiones: [{ tipo: decision.tipo, confianza, articulo: articulo?.codigo ?? null }],
        confianza,
        articuloId: articulo?.id,
        transferencia: decision.tipo === 'baja_confianza',
      },
    });
    return respuesta;
  }

  private async ejecutar(
    usuarioId: string,
    texto: string,
    decision: ReturnType<typeof decidirTurno>,
    articulo: { id: string; codigo: string; titulo: string; pasos: string } | null,
    redireccion?: string,
  ): Promise<string> {
    if (decision.tipo === 'privacidad') {
      return 'Puede haber datos de un paciente. No los proceso ni los envío al modelo. Cuéntame solo el problema del equipo, sin nombres ni documentos clínicos.';
    }
    if (decision.tipo === 'credencial') {
      return 'No envíes contraseñas ni códigos. No los guardo. Pide el desbloqueo a la mesa sin escribir la clave.';
    }
    if (decision.tipo === 'software') {
      const mensaje = redireccion ?? 'Envía tu solicitud al área responsable de desarrollo de software';
      await this.descartar(usuarioId, texto, mensaje);
      return `Esto es un cambio de software, no un soporte de equipo. ${mensaje}`;
    }
    if (decision.tipo === 'consultar_estado') {
      const propios = await this.prisma.ticket.findMany({
        where: { solicitanteId: usuarioId, deletedAt: null },
        orderBy: { fechaCreacion: 'desc' },
        take: 5,
        select: { numero: true, estado: true },
      });
      if (propios.length === 0) {
        return 'No tienes casos abiertos a tu nombre.';
      }
      return propios.map((ticket) => `${ticket.numero}: ${ticket.estado}`).join('. ');
    }
    if (decision.tipo === 'baja_confianza') {
      return 'No estoy seguro de cómo clasificarlo. Lo dejo con un analista.';
    }
    if (decision.tipo === 'guiar' && articulo) {
      await this.prisma.baseConocimiento.update({ where: { id: articulo.id }, data: { usos: { increment: 1 } } });
      return `${articulo.codigo}. ${articulo.titulo}. ${articulo.pasos} Si ya quedó, respóndeme «ya quedó».`;
    }
    if (decision.tipo === 'resuelto_n1') {
      return 'Quedó registrado como resuelto en N1. Confirma por la web y califica de 1 a 5. No cierro casos que ya fueron escalados.';
    }
    const numero = await this.crearDelUsuario(usuarioId, texto);
    return numero
      ? `Abrí el caso ${numero}. Un técnico continúa la atención.`
      : 'Para abrir el caso dime la sede y el puesto, por ejemplo «sede norte puesto 12».';
  }

  private async buscarPublicado(texto: string) {
    // Hasta 4 palabras de la consulta (las más largas): basta con que el artículo mencione una.
    const palabras = [...new Set(texto.split(/[^\p{L}\d]+/u).filter((parte) => parte.length > 4))]
      .sort((a, b) => b.length - a.length)
      .slice(0, 4);
    const buscadas = palabras.length > 0 ? palabras : [texto];
    return this.prisma.baseConocimiento.findFirst({
      where: {
        estado: 'PUBLICADO',
        deletedAt: null,
        OR: buscadas.flatMap((palabra) => [
          { titulo: { contains: palabra, mode: 'insensitive' as const } },
          { pasos: { contains: palabra, mode: 'insensitive' as const } },
        ]),
      },
      select: { id: true, codigo: true, titulo: true, pasos: true },
    });
  }

  private async contarGuias(usuarioId: string): Promise<number> {
    const desde = new Date(Date.now() - 2 * 60 * 60 * 1000);
    const filas = await this.prisma.conversacionIa.findMany({
      where: { usuarioId, fecha: { gte: desde } },
      select: { decisiones: true },
    });
    return filas.filter((fila) => JSON.stringify(fila.decisiones).includes('guiar')).length;
  }

  private async tieneEscalado(usuarioId: string): Promise<boolean> {
    const escalado = await this.prisma.escalamiento.findFirst({
      where: {
        ticket: {
          solicitanteId: usuarioId,
          deletedAt: null,
          estado: { notIn: ['CERRADO', 'CANCELADO', 'DESCARTADO'] },
        },
      },
    });
    return Boolean(escalado);
  }

  private async descartar(usuarioId: string, texto: string, mensaje: string) {
    const ubicacion = await this.ubicacionDe(usuarioId, texto);
    if (!ubicacion) {
      return;
    }
    const categoria = await this.prisma.categoria.findFirst({ where: { deletedAt: null }, select: { id: true } });
    if (!categoria) {
      return;
    }
    const creado = await this.tickets.crear(usuarioId, {
      categoriaId: categoria.id,
      titulo: texto.slice(0, 120),
      descripcion: texto,
      ubicacionId: ubicacion.id,
      puedeTrabajar: true,
      personas: 1,
      areaCompleta: false,
    });
    await this.prisma.ticket.update({
      where: { id: creado.id },
      data: {
        estado: 'DESCARTADO',
        motivoDescarte: 'Requiere desarrollo de software',
        reglaDescarte: 'frontera-software',
        mensajeRedireccion: mensaje,
      },
    });
  }

  private async crearDelUsuario(usuarioId: string, texto: string): Promise<string | null> {
    const ubicacion = await this.ubicacionDe(usuarioId, texto);
    const categoria = await this.categoriaDe(texto);
    if (!ubicacion || !categoria) {
      return null;
    }
    const impacto = impactoDesdeTexto(texto);
    const creado = await this.tickets.crear(usuarioId, {
      categoriaId: categoria,
      titulo: texto.slice(0, 120),
      descripcion: texto,
      ubicacionId: ubicacion.id,
      puedeTrabajar: impacto.puedeTrabajar,
      personas: impacto.personas,
      areaCompleta: impacto.areaCompleta,
    });
    return creado.numero;
  }

  private async ubicacionDe(usuarioId: string, texto: string) {
    const usuario = await this.prisma.usuario.findUnique({
      where: { id: usuarioId },
      select: { ubicacionHabitualId: true, sedeId: true },
    });
    // Solo ubicaciones de la empresa de la persona.
    if (!usuario?.sedeId) return null;
    const deSuEmpresa = { deletedAt: null, sedeId: usuario.sedeId };
    if (/puesto|sede/i.test(texto)) {
      const coincidencia = await this.prisma.ubicacion.findFirst({
        where: { ...deSuEmpresa, nombre: { contains: 'puesto', mode: 'insensitive' } },
      });
      if (coincidencia) return coincidencia;
    }
    if (usuario.ubicacionHabitualId) {
      return this.prisma.ubicacion.findFirst({ where: { ...deSuEmpresa, id: usuario.ubicacionHabitualId } });
    }
    return null;
  }

  private async categoriaDe(texto: string): Promise<string | null> {
    const nombre = /\b(internet|wifi|vpn|red)\b/i.test(texto)
      ? 'Redes'
      : /\b(impresora|tóner|toner|escáner|escaner)\b/i.test(texto)
        ? 'Impresión'
        : /\b(correo|usuario|carpeta)\b/i.test(texto)
          ? 'Cuentas'
          : /\b(word|excel|pdf|navegador)\b/i.test(texto)
            ? 'Ofimática'
            : 'Hardware';
    const categoria = await this.prisma.categoria.findFirst({
      where: { nombre, deletedAt: null },
      select: { id: true },
    });
    return categoria?.id ?? null;
  }
}
