import { empresaDe } from '../auth/alcance-empresa';
import { HttpException, HttpStatus, Inject, Injectable } from '@nestjs/common';
import type { LlmProvider, MensajeLlm, ParteMensaje } from '../../adapters/contratos';
import { LLM } from '../../adapters/adaptadores.module';
import { describirError, registrar } from '../../common/log/registro';
import { PrismaService } from '../../prisma/prisma.service';
import { inicioDeDiaYMes } from '../agente-ia/agente-experto';
import { GUIA_DE_ATENCION_CASO, buscarTemas, textoDeConocimiento } from '../agente-ia/conocimiento-ti';
import { textoDeImpacto } from './ans';
import { contieneDatoSensible, textoSinSecretos } from '../agente-ia/agente-turno';
import { AvisosService } from '../notificaciones/avisos.service';
import { TiempoRealGateway } from '../notificaciones/tiempo-real.gateway';
import {
  PROMPT_ASIS_TICKET,
  indicacionDeTurno,
  saludoDeAsis,
  MINUTOS_ESPERA_ASIS,
  TEXTO_ABANDONADO,
  TEXTO_CREDENCIAL,
  vencimientoAsis,
  TEXTO_DERIVADO,
  TEXTO_PACIENTE,
  TEXTO_RESUELTO,
  TEXTO_SIN_RESPUESTA,
  TEXTO_TECNICO_PEDIDO,
  descripcionDePersona,
  leerDecisionAsis,
  limpiarMensajeAsis,
  puedePedirTecnico,
  requiereTecnicoDeEntrada,
} from './asis-ticket';

const MAX_IMAGENES = 2;
const MAX_BYTES_IMAGEN = 2_500_000;

type TicketAsis = {
  id: string;
  numero: string;
  titulo: string;
  descripcion: string;
  estado: string;
  asisEstado: string | null;
  responsableId: string | null;
  solicitanteId: string;
  sedeId: string | null;
  empresaServidor: string | null;
  empresaCod: string | null;
  impactoPuedeTrabajar: boolean | null;
  impactoPersonas: number | null;
  prioridad: { codigo: string } | null;
  solicitante: { nombre: string };
};

/** ASIS como primer atendedor de los tickets que abre un solicitante. */
@Injectable()
export class AsisTicketService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly avisos: AvisosService,
    private readonly tiempo: TiempoRealGateway,
    @Inject(LLM) private readonly llm: LlmProvider,
  ) {}

  /** Primera lectura del caso. Responde de inmediato y trabaja en segundo plano (el modelo puede tardar). */
  async iniciar(solicitanteId: string, ticketId: string): Promise<{ iniciado: boolean }> {
    const propio = await this.prisma.ticket.findFirst({
      where: { id: ticketId, solicitanteId, deletedAt: null },
      select: { id: true },
    });
    if (!propio) {
      throw new HttpException({ code: 'not_found', message: 'No se encontró el ticket.' }, HttpStatus.NOT_FOUND);
    }
    // Se reclama una sola vez: si la pantalla pide dos veces, ASIS lee el caso una vez.
    const reclamado = await this.prisma.ticket.updateMany({
      where: { id: ticketId, asisEstado: 'ATENDIENDO', asisIniciadoEn: null },
      data: { asisIniciadoEn: new Date() },
    });
    if (reclamado.count === 0) {
      return { iniciado: false };
    }
    void this.pensar(ticketId, true).catch((error) => this.registrarFallo(ticketId, error));
    return { iniciado: true };
  }

  /** La persona escribió (o adjuntó algo) mientras ASIS la atiende: ASIS contesta en segundo plano. */
  responder(ticketId: string): void {
    void this.pensar(ticketId, false).catch((error) => this.registrarFallo(ticketId, error));
  }

  async pedirTecnico(solicitanteId: string, ticketId: string): Promise<{ estado: string }> {
    const ticket = await this.propio(solicitanteId, ticketId);
    if (ticket.asisEstado === 'TECNICO_SOLICITADO' || ticket.asisEstado === 'DERIVADO') {
      return { estado: ticket.asisEstado };
    }
    if (ticket.asisEstado !== 'ATENDIENDO') {
      throw new HttpException(
        { code: 'conflict', message: 'Este caso ya tiene quien lo atienda.' },
        HttpStatus.CONFLICT,
      );
    }
    const respuestas = await this.prisma.mensaje.count({ where: { ticketId, autorTipo: 'AGENTE_IA' } });
    if (!puedePedirTecnico(respuestas)) {
      throw new HttpException(
        { code: 'conflict', message: 'Primero prueba lo que te sugiere ASIS. Si no funciona, vuelve a pedirlo.' },
        HttpStatus.CONFLICT,
      );
    }
    await this.prisma.ticket.update({ where: { id: ticketId }, data: { asisEstado: 'TECNICO_SOLICITADO' } });
    await this.historial(ticket, solicitanteId, 'asis_tecnico_solicitado', { asisEstado: 'TECNICO_SOLICITADO' });
    await this.publicar(ticket, TEXTO_TECNICO_PEDIDO);
    await this.avisarAdministradores(ticket, `${ticket.numero}: ${ticket.solicitante.nombre} pide un técnico`);
    this.emitirEstado(ticket, 'TECNICO_SOLICITADO');
    return { estado: 'TECNICO_SOLICITADO' };
  }

  /** «Ya quedó»: la persona confirma que la guía de ASIS resolvió el problema. */
  async resuelto(solicitanteId: string, ticketId: string): Promise<{ estado: string }> {
    const ticket = await this.propio(solicitanteId, ticketId);
    if (!ticket.asisEstado || ticket.asisEstado === 'RESUELTO' || ticket.responsableId) {
      throw new HttpException({ code: 'conflict', message: 'Este caso ya no lo atiende ASIS.' }, HttpStatus.CONFLICT);
    }
    const habiaTecnicoPedido = ticket.asisEstado !== 'ATENDIENDO';
    const ahora = new Date();
    await this.prisma.ticket.update({
      where: { id: ticketId },
      data: {
        estado: 'CERRADO',
        asisEstado: 'RESUELTO',
        solucionAplicada: 'Resuelto con la guía de ASIS; el solicitante confirmó que quedó.',
        fechaResolucion: ahora,
        fechaCierre: ahora,
      },
    });
    await this.historial(ticket, solicitanteId, 'cierre_asis', { estado: 'CERRADO', asisEstado: 'RESUELTO' });
    await this.publicar(ticket, TEXTO_RESUELTO);
    if (habiaTecnicoPedido) {
      await this.avisarAdministradores(
        ticket,
        `${ticket.numero} ya quedó resuelto`,
        'La persona lo resolvió sola; ya no necesita técnico.',
      );
    }
    this.tiempo.emitirTicket(ticketId, 'ticket:estado', {
      ticketId,
      estado: 'CERRADO',
      estadoNombre: 'Cerrado',
      asisEstado: 'RESUELTO',
    });
    this.tiempo.emitir(ticket.solicitanteId, 'ticket:estado', {
      ticketId,
      estado: 'CERRADO',
      estadoNombre: 'Cerrado',
      asisEstado: 'RESUELTO',
    });
    return { estado: 'CERRADO' };
  }

  /** Un técnico quedó a cargo: ASIS se despide en el chat. */
  async traspasar(ticketId: string, nombreResponsable: string): Promise<void> {
    const ticket = await this.cargar(ticketId);
    if (!ticket) return;
    await this.publicar(
      ticket,
      `Tu caso ya está en manos de ${nombreResponsable}, quien te seguirá atendiendo por aquí.`,
    );
  }

  /** Mensaje de ASIS en el chat del ticket (se guarda y se envía en vivo). */
  async publicar(
    ticket: Pick<TicketAsis, 'id' | 'numero' | 'solicitanteId' | 'responsableId'>,
    textoBase: string,
  ): Promise<void> {
    // El primer mensaje de ASIS en el ticket siempre empieza presentándose, sea cual sea el motivo.
    const previos = await this.prisma.mensaje.count({ where: { ticketId: ticket.id, autorTipo: 'AGENTE_IA' } });
    let texto = textoBase;
    if (previos === 0) {
      const persona = await this.prisma.usuario.findUnique({
        where: { id: ticket.solicitanteId },
        select: { nombres: true, nombre: true },
      });
      texto = `${saludoDeAsis(persona?.nombres || persona?.nombre)}\n\n${textoBase}`;
    }
    const mensaje = await this.prisma.mensaje.create({
      data: {
        ticketId: ticket.id,
        autorTipo: 'AGENTE_IA',
        autorId: null,
        canal: 'WEB',
        contenido: texto,
        estadoEntrega: 'ENTREGADO',
      },
    });
    const payload = {
      id: mensaje.id,
      canal: mensaje.canal,
      autorTipo: 'AGENTE_IA',
      autorId: null,
      autor: 'ASIS',
      contenido: texto,
      fecha: mensaje.fecha,
      ticketId: ticket.id,
      adjuntoId: null,
      adjunto: null,
    };
    this.tiempo.emitirTicket(ticket.id, 'ticket:mensaje', payload);
    this.tiempo.emitir(ticket.solicitanteId, 'ticket:mensaje', payload);
    await this.avisos
      .avisar({
        evento: 'nuevo_mensaje',
        usuarios: [ticket.solicitanteId],
        titulo: `Mensaje en ${ticket.numero}`,
        cuerpo: texto.slice(0, 160),
        clave: () => `msg:${ticket.id}:${mensaje.id}`,
        ticketId: ticket.id,
        agrupar: { prefijo: `msg:${ticket.id}:`, titulo: `Mensajes nuevos en ${ticket.numero}` },
      })
      .catch(() => undefined);
  }

  // ---------------------------------------------------------------------------------------------

  private async pensar(ticketId: string, primera: boolean): Promise<void> {
    const ticket = await this.cargar(ticketId);
    if (!ticket || ticket.asisEstado !== 'ATENDIENDO') {
      return;
    }
    const hilo = await this.prisma.mensaje.findMany({
      where: { ticketId },
      orderBy: { fecha: 'asc' },
      take: 40,
      select: {
        autorTipo: true,
        contenido: true,
        adjunto: { select: { id: true, nombre: true, mime: true, tamano: true } },
      },
    });
    const ultimoDePersona = [...hilo].reverse().find((fila) => fila.autorTipo === 'USUARIO');
    const textoPersona = [descripcionDePersona(ticket.descripcion), ultimoDePersona?.contenido ?? ''].join('\n');
    const dato = contieneDatoSensible(textoPersona);
    if (dato === 'credencial') {
      await this.publicar(ticket, TEXTO_CREDENCIAL);
      return;
    }
    if (dato === 'privacidad') {
      await this.publicar(ticket, TEXTO_PACIENTE);
      return;
    }
    // Con modelo, ASIS lee el caso. Sin modelo, lo que claramente necesita técnico no se adivina con un artículo.
    if (
      primera &&
      this.llm.modo !== 'real' &&
      requiereTecnicoDeEntrada(`${ticket.titulo}\n${descripcionDePersona(ticket.descripcion)}`)
    ) {
      await this.derivar(ticket, 'regla');
      return;
    }
    if (await this.superoElTope()) {
      await this.derivar(ticket, 'tope', TEXTO_SIN_RESPUESTA);
      return;
    }
    if (this.llm.modo !== 'real') {
      await this.sinModelo(ticket, textoPersona);
      return;
    }
    let salida = '';
    try {
      const mensajes = await this.armarConversacion(ticket, hilo);
      const respuesta = await this.llm.chat(mensajes, []);
      salida = respuesta.content.trim();
    } catch (error) {
      registrar(
        'warn',
        'ASIS no pudo consultar el modelo de IA al atender un ticket. Revisa LLM_BASE_URL, LLM_API_KEY, LLM_MODEL y el saldo de la cuenta.',
        {
          evento: 'asis_ticket_sin_respuesta',
          ticket: ticket.numero,
          causa: describirError(error).mensaje,
        },
      );
      await this.derivar(ticket, 'sin_modelo', TEXTO_SIN_RESPUESTA);
      return;
    }
    const decision = leerDecisionAsis(salida);
    await this.prisma.conversacionIa.create({
      data: {
        usuarioId: ticket.solicitanteId,
        ticketId: ticket.id,
        decisiones: [{ tipo: 'experto', origen: 'ticket', decision: decision.tipo }],
      },
    });
    if (decision.tipo === 'TECNICO') {
      await this.derivar(ticket, 'modelo');
      return;
    }
    const actual = await this.cargar(ticket.id);
    if (actual?.asisEstado !== 'ATENDIENDO') return;
    await this.publicar(ticket, decision.mensaje);
  }

  /** Sin modelo de IA conectado: solo se ayuda si hay un artículo publicado en la base de conocimiento. */
  private async sinModelo(ticket: TicketAsis, texto: string): Promise<void> {
    const palabra = texto.split(/\s+/).find((parte) => parte.length > 4);
    const articulo = palabra
      ? await this.prisma.baseConocimiento.findFirst({
          where: {
            estado: 'PUBLICADO',
            deletedAt: null,
            OR: [
              { titulo: { contains: palabra, mode: 'insensitive' } },
              { pasos: { contains: palabra, mode: 'insensitive' } },
            ],
          },
          select: { id: true, titulo: true, pasos: true },
        })
      : null;
    if (!articulo) {
      await this.derivar(ticket, 'sin_articulo');
      return;
    }
    await this.prisma.baseConocimiento.update({ where: { id: articulo.id }, data: { usos: { increment: 1 } } });
    await this.publicar(ticket, limpiarMensajeAsis(`${articulo.pasos} ¿Te funcionó? Cuéntame cómo te fue.`));
  }

  /** Pasa a un técnico los casos donde ASIS no respondió o la persona dejó la conversación. */
  async vencerEsperas(ahora: Date = new Date()): Promise<number> {
    const limite = new Date(ahora.getTime() - MINUTOS_ESPERA_ASIS * 60_000);
    const casos = await this.prisma.ticket.findMany({
      where: {
        deletedAt: null,
        asisEstado: 'ATENDIENDO',
        responsableId: null,
        estado: { in: ['NUEVO', 'ESCALADO', 'REABIERTO'] },
        fechaCreacion: { lt: limite },
        mensajes: { none: { fecha: { gte: limite } } },
      },
      orderBy: { fechaCreacion: 'asc' },
      select: {
        id: true,
        numero: true,
        titulo: true,
        descripcion: true,
        estado: true,
        asisEstado: true,
        responsableId: true,
        solicitanteId: true,
        sedeId: true,
        empresaServidor: true,
        empresaCod: true,
        impactoPuedeTrabajar: true,
        impactoPersonas: true,
        prioridad: { select: { codigo: true } },
        fechaCreacion: true,
        solicitante: { select: { nombre: true } },
        mensajes: { orderBy: { fecha: 'desc' }, take: 1, select: { autorTipo: true, fecha: true } },
      },
    });
    let derivados = 0;
    for (const caso of casos) {
      const motivo = vencimientoAsis(caso.mensajes[0] ?? null, caso.fechaCreacion, ahora);
      if (!motivo) continue;
      const texto = motivo === 'abandonado' ? TEXTO_ABANDONADO : TEXTO_SIN_RESPUESTA;
      if (await this.derivar(caso, motivo, texto)) derivados += 1;
    }
    return derivados;
  }

  private async derivar(ticket: TicketAsis, motivo: string, texto = TEXTO_DERIVADO): Promise<boolean> {
    // Solo si ASIS sigue a cargo: mientras pensaba, el caso pudo asignarse o cerrarse.
    const cambiado = await this.prisma.ticket.updateMany({
      where: { id: ticket.id, asisEstado: 'ATENDIENDO', responsableId: null, deletedAt: null },
      data: { asisEstado: 'DERIVADO' },
    });
    if (cambiado.count === 0) return false;
    await this.historial(ticket, null, 'asis_derivado', { asisEstado: 'DERIVADO', motivo });
    await this.publicar(ticket, texto);
    await this.avisarAdministradores(ticket, `${ticket.numero} necesita un técnico`);
    this.emitirEstado(ticket, 'DERIVADO');
    return true;
  }

  private async armarConversacion(
    ticket: TicketAsis,
    hilo: {
      autorTipo: string;
      contenido: string;
      adjunto: { id: string; nombre: string; mime: string; tamano: number } | null;
    }[],
  ): Promise<MensajeLlm[]> {
    const imagenes = new Set<string>();
    for (const fila of [...hilo].reverse()) {
      if (fila.adjunto && this.esImagenLeible(fila.adjunto) && imagenes.size < MAX_IMAGENES) {
        imagenes.add(fila.adjunto.id);
      }
    }
    const turnos: MensajeLlm[] = [];
    const sumar = (role: 'user' | 'assistant', partes: ParteMensaje[]) => {
      const previo = turnos.at(-1);
      if (previo && previo.role === role) {
        previo.content = [
          ...(typeof previo.content === 'string' ? [{ type: 'text' as const, text: previo.content }] : previo.content),
          ...partes,
        ];
      } else {
        turnos.push({ role, content: partes });
      }
    };
    for (const fila of hilo) {
      const lado = fila.autorTipo === 'USUARIO' ? 'user' : 'assistant';
      const texto = textoSinSecretos(fila.contenido);
      if (lado === 'user' && contieneDatoSensible(fila.contenido)) {
        continue;
      }
      const partes: ParteMensaje[] = [
        {
          type: 'text',
          text: fila.adjunto ? `${texto}\n(La persona adjuntó una imagen: ${fila.adjunto.nombre})` : texto,
        },
      ];
      if (fila.adjunto && imagenes.has(fila.adjunto.id)) {
        const url = await this.imagenComoUrl(fila.adjunto.id);
        if (url) partes.push({ type: 'image_url', image_url: { url } });
      }
      sumar(lado, partes);
    }
    // El modelo siempre debe empezar y terminar con un turno de la persona.
    while (turnos[0]?.role === 'assistant') turnos.shift();
    if (turnos.at(-1)?.role === 'assistant' || turnos.length === 0) {
      turnos.push({ role: 'user', content: 'Revisa mi caso.' });
    }
    const previos = hilo.filter((fila) => fila.autorTipo === 'AGENTE_IA').length;
    const impacto = textoDeImpacto({
      puedeTrabajar: ticket.impactoPuedeTrabajar,
      personas: ticket.impactoPersonas,
      prioridad: ticket.prioridad?.codigo ?? null,
    });
    const caso = `Caso ${ticket.numero}. Título: ${ticket.titulo}. Descripción: ${textoSinSecretos(descripcionDePersona(ticket.descripcion))}\n${impacto}\n${indicacionDeTurno(previos)}`;
    const apoyo = textoDeConocimiento(
      buscarTemas(`${ticket.titulo} ${descripcionDePersona(ticket.descripcion)}`),
      false,
    );
    const sistema = [PROMPT_ASIS_TICKET, GUIA_DE_ATENCION_CASO, apoyo, caso].filter(Boolean).join('\n\n');
    return [{ role: 'system', content: sistema }, ...turnos];
  }

  private esImagenLeible(adjunto: { mime: string; tamano: number }): boolean {
    return /^image\/(png|jpeg)$/i.test(adjunto.mime) && adjunto.tamano <= MAX_BYTES_IMAGEN;
  }

  private async imagenComoUrl(adjuntoId: string): Promise<string | null> {
    const fila = await this.prisma.adjunto.findUnique({
      where: { id: adjuntoId },
      select: { mime: true, contenido: true },
    });
    if (!fila?.contenido) return null;
    return `data:${fila.mime.toLowerCase()};base64,${Buffer.from(fila.contenido).toString('base64')}`;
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

  private async avisarAdministradores(ticket: TicketAsis, titulo: string, cuerpo?: string): Promise<void> {
    const admins = await this.avisos.idsAdministradores([ticket.solicitanteId], ticket.sedeId, empresaDe(ticket));
    await this.avisos
      .avisar({
        evento: 'tecnico_solicitado',
        usuarios: admins,
        titulo,
        cuerpo: cuerpo ?? `${ticket.titulo}. Asígnalo a un técnico.`,
        clave: (usuarioId) => `tecnico:${ticket.id}:${usuarioId}:${Date.now()}`,
        ticketId: ticket.id,
        enlace: `/tickets/${ticket.id}`,
      })
      .catch(() => undefined);
  }

  private emitirEstado(ticket: TicketAsis, asisEstado: string): void {
    const payload = { ticketId: ticket.id, estado: ticket.estado, asisEstado };
    this.tiempo.emitirTicket(ticket.id, 'ticket:estado', payload);
    this.tiempo.emitir(ticket.solicitanteId, 'ticket:estado', payload);
  }

  private async historial(
    ticket: TicketAsis,
    usuarioId: string | null,
    tipo: string,
    datos: Record<string, unknown>,
  ): Promise<void> {
    await this.prisma.historial
      .create({ data: { ticketId: ticket.id, usuarioId, tipo, datosNuevos: { numero: ticket.numero, ...datos } } })
      .catch(() => undefined);
  }

  private async propio(solicitanteId: string, ticketId: string): Promise<TicketAsis> {
    const ticket = await this.cargar(ticketId);
    if (!ticket || ticket.solicitanteId !== solicitanteId) {
      throw new HttpException({ code: 'not_found', message: 'No se encontró el ticket.' }, HttpStatus.NOT_FOUND);
    }
    return ticket;
  }

  private cargar(ticketId: string): Promise<TicketAsis | null> {
    return this.prisma.ticket.findFirst({
      where: { id: ticketId, deletedAt: null },
      select: {
        id: true,
        numero: true,
        titulo: true,
        descripcion: true,
        estado: true,
        asisEstado: true,
        responsableId: true,
        solicitanteId: true,
        sedeId: true,
        empresaServidor: true,
        empresaCod: true,
        impactoPuedeTrabajar: true,
        impactoPersonas: true,
        prioridad: { select: { codigo: true } },
        solicitante: { select: { nombre: true } },
      },
    });
  }

  private registrarFallo(ticketId: string, error: unknown): void {
    registrar('error', 'ASIS no pudo atender un ticket. Revisa la causa y que la base de datos esté disponible.', {
      evento: 'asis_ticket_error',
      ticketId,
      causa: describirError(error).mensaje,
    });
    // El caso no se queda esperando: pasa a un técnico.
    void this.cargar(ticketId)
      .then((ticket) => (ticket ? this.derivar(ticket, 'error', TEXTO_SIN_RESPUESTA) : false))
      .catch(() => undefined);
  }
}
