import { Controller, Get, Injectable, Module, Query, UseGuards } from '@nestjs/common';
import { HttpException, HttpStatus } from '@nestjs/common';
import { ESTADO_TICKET } from '@sis/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { AuthModule } from '../auth/auth.module';
import { CualquierPermiso, PermisoGuard } from '../auth/permiso.guard';
import { SesionGuard } from '../auth/sesion.guard';

const ETIQUETA_EVENTO: Record<string, string> = {
  creacion: 'Creación del ticket',
  asignacion: 'Asignación',
  escalamiento: 'Escalamiento',
  cambio_estado: 'Cambio de estado',
  validacion: 'Paso a validación',
  confirmacion: 'Confirmación del solicitante',
  reapertura: 'Reapertura',
  cierre_automatico: 'Cierre automático (24 h)',
  mensaje: 'Mensaje',
  decision_agente: 'Decisión del agente IA',
  entrega_whatsapp: 'Entrega WhatsApp',
  firma: 'Firma de acta',
  acta_generada: 'Acta generada',
};

function texto(valor: unknown): string {
  if (valor == null) return '';
  if (typeof valor === 'string' || typeof valor === 'number' || typeof valor === 'boolean') return String(valor);
  try {
    return JSON.stringify(valor);
  } catch {
    return '';
  }
}

function narrarEvento(tipo: string, detalle: unknown): string {
  const datos = (detalle && typeof detalle === 'object' ? detalle : {}) as Record<string, unknown>;
  switch (tipo) {
    case 'creacion':
      return [
        datos.creadoPorNombre ? `Creado por ${texto(datos.creadoPorNombre)}` : 'Ticket creado',
        datos.equipoNombre ? `equipo ${texto(datos.equipoNombre)}` : '',
        datos.equipoSerial ? `serial ${texto(datos.equipoSerial)}` : '',
      ]
        .filter(Boolean)
        .join(', ');
    case 'asignacion':
      return [
        datos.responsableNombre ? `Asignado a ${texto(datos.responsableNombre)}` : 'Asignación',
        datos.asignadoPorNombre ? `por ${texto(datos.asignadoPorNombre)}` : '',
        datos.nivel ? `nivel ${texto(datos.nivel)}` : '',
      ]
        .filter(Boolean)
        .join(', ');
    case 'escalamiento':
      return [
        datos.nivel ? `Escaló a ${texto(datos.nivel)}` : 'Escalamiento',
        datos.responsableNombre ? `responsable ${texto(datos.responsableNombre)}` : '',
        datos.observacion ? `motivo: ${texto(datos.observacion)}` : '',
      ]
        .filter(Boolean)
        .join(', ');
    case 'validacion':
      return [
        'Pasó a validación',
        datos.solucionAplicada ? `solución: ${texto(datos.solucionAplicada)}` : '',
        datos.nivel ? `nivel ${texto(datos.nivel)}` : '',
      ]
        .filter(Boolean)
        .join(', ');
    case 'cambio_estado':
      return [
        datos.estado
          ? `Estado ${ESTADO_TICKET[datos.estado as keyof typeof ESTADO_TICKET] ?? texto(datos.estado)}`
          : 'Cambio de estado',
        datos.solucionAplicada ? `solución: ${texto(datos.solucionAplicada)}` : '',
      ]
        .filter(Boolean)
        .join(', ');
    case 'confirmacion':
      return [
        'Solicitante confirmó el cierre',
        datos.calificacion != null ? `calificación ${texto(datos.calificacion)}` : '',
      ]
        .filter(Boolean)
        .join(', ');
    case 'reapertura':
      return ['Solicitante reportó inconvenientes', datos.comentario ? `comentario: ${texto(datos.comentario)}` : '']
        .filter(Boolean)
        .join(', ');
    case 'cierre_automatico':
      return texto(datos.motivo) || 'Cierre automático sin confirmación en 24 h';
    case 'mensaje':
      return texto(datos.contenido);
    default:
      return Object.entries(datos)
        .map(([clave, valor]) => `${clave}: ${texto(valor)}`)
        .join(', ');
  }
}

@Injectable()
export class ReportesService {
  constructor(private readonly prisma: PrismaService) {}

  async resumen() {
    const porNivel = await this.prisma.ticket.groupBy({
      by: ['nivel'],
      where: { deletedAt: null },
      _count: { _all: true },
    });
    const satisfaccion = await this.prisma.ticket.aggregate({
      where: { calificacion: { not: null } },
      _avg: { calificacion: true },
      _count: { calificacion: true },
    });
    const cerrados = await this.prisma.ticket.findMany({
      where: { fechaResolucion: { not: null }, deletedAt: null },
      select: { fechaCreacion: true, fechaResolucion: true, fechaObjetivoSolucion: true },
      take: 300,
    });
    const horas = cerrados
      .map((ticket) => (ticket.fechaResolucion!.getTime() - ticket.fechaCreacion.getTime()) / 3_600_000)
      .filter((valor) => valor >= 0);
    const promedioHoras = horas.length ? Math.round((horas.reduce((a, b) => a + b, 0) / horas.length) * 10) / 10 : 0;
    const conMeta = cerrados.filter((ticket) => ticket.fechaObjetivoSolucion);
    const aTiempo = conMeta.filter((ticket) => ticket.fechaResolucion! <= ticket.fechaObjetivoSolucion!).length;
    const cumplimientoAns = conMeta.length ? Math.round((aTiempo / conMeta.length) * 1000) / 10 : 0;
    const conversaciones = await this.prisma.conversacionIa.findMany({ select: { decisiones: true }, take: 500 });
    const resueltosPorIa = conversaciones.filter((fila) => JSON.stringify(fila.decisiones).includes('resuelto_n1')).length;
    const equipos = await this.prisma.ticket.groupBy({
      by: ['equipoId'],
      where: { equipoId: { not: null }, deletedAt: null },
      _count: { _all: true },
      orderBy: { _count: { equipoId: 'desc' } },
      take: 5,
    });
    return {
      porNivel: porNivel.map((fila) => ({ nivel: fila.nivel, total: fila._count._all })),
      satisfaccion: satisfaccion._avg.calificacion ?? 0,
      calificaciones: satisfaccion._count.calificacion,
      promedioHoras,
      cumplimientoAns,
      casosConMeta: conMeta.length,
      atencionesAgente: conversaciones.length,
      resueltosPorIa,
      equipos: equipos.map((fila) => ({ equipoId: fila.equipoId, total: fila._count._all })),
    };
  }

  async trazabilidadPorNumero(numeroRaw: string) {
    const numero = numeroRaw.trim().toUpperCase();
    if (!numero) {
      throw new HttpException({ code: 'validation_error', message: 'Indica el número del ticket.' }, HttpStatus.BAD_REQUEST);
    }
    const ticket = await this.prisma.ticket.findFirst({
      where: {
        deletedAt: null,
        OR: [{ numero }, { numero: { equals: numero, mode: 'insensitive' } }],
      },
      include: {
        solicitante: { select: { id: true, nombre: true } },
        responsable: { select: { id: true, nombre: true } },
        historial: {
          orderBy: { fecha: 'asc' },
          include: { usuario: { select: { id: true, nombre: true } } },
        },
        mensajes: {
          orderBy: { fecha: 'asc' },
          include: { autor: { select: { nombre: true } } },
        },
        escalamientos: {
          orderBy: { fecha: 'asc' },
          include: { usuario: { select: { nombre: true } } },
        },
      },
    });
    if (!ticket) {
      throw new HttpException({ code: 'not_found', message: `No se encontró el ticket ${numero}.` }, HttpStatus.NOT_FOUND);
    }

    const eventos = [
      ...ticket.historial.map((fila) => ({
        fecha: fila.fecha,
        tipo: fila.tipo,
        etiqueta: ETIQUETA_EVENTO[fila.tipo] || fila.tipo,
        quien: fila.usuario?.nombre ?? 'Sistema',
        detalle: fila.datosNuevos,
        narracion: narrarEvento(fila.tipo, fila.datosNuevos),
      })),
      ...ticket.mensajes.map((fila) => ({
        fecha: fila.fecha,
        tipo: 'mensaje',
        etiqueta: fila.autorTipo === 'USUARIO' ? 'Mensaje del solicitante' : 'Respuesta al solicitante',
        quien: fila.autor?.nombre ?? fila.canal,
        detalle: { contenido: fila.contenido, autorTipo: fila.autorTipo, canal: fila.canal },
        narracion: fila.contenido,
      })),
      ...ticket.escalamientos.map((fila) => ({
        fecha: fila.fecha,
        tipo: 'escalamiento',
        etiqueta: 'Escalamiento',
        quien: fila.usuario?.nombre ?? 'Sistema',
        detalle: {
          nivel: fila.nivelDestino,
          observacion: fila.motivo,
          nivelOrigen: fila.nivelOrigen,
        },
        narracion: narrarEvento('escalamiento', {
          nivel: fila.nivelDestino,
          observacion: fila.motivo,
        }),
      })),
    ].sort((a, b) => a.fecha.getTime() - b.fecha.getTime());

    const unico: typeof eventos = [];
    const vistos = new Set<string>();
    for (const evento of eventos) {
      const clave = `${evento.tipo}|${evento.fecha.toISOString()}|${evento.narracion}`;
      if (vistos.has(clave)) continue;
      vistos.add(clave);
      unico.push(evento);
    }

    return {
      ticket: {
        id: ticket.id,
        numero: ticket.numero,
        titulo: ticket.titulo,
        estado: ticket.estado,
        estadoNombre: ESTADO_TICKET[ticket.estado as keyof typeof ESTADO_TICKET] ?? ticket.estado,
        nivel: ticket.nivel,
        solicitante: ticket.solicitante,
        responsable: ticket.responsable,
        equipoNombre: ticket.equipoNombre,
        equipoSerial: ticket.equipoSerial,
        solucionAplicada: ticket.solucionAplicada,
        fechaCreacion: ticket.fechaCreacion,
        fechaResolucion: ticket.fechaResolucion,
        fechaCierre: ticket.fechaCierre,
      },
      eventos: unico,
    };
  }

  async atencionesPorTecnico(tecnicoId?: string) {
    const tecnicos = await this.prisma.usuario.findMany({
      where: {
        deletedAt: null,
        activo: true,
        rol: { in: ['TECNICO', 'ADMINISTRADOR'] },
        ...(tecnicoId ? { id: tecnicoId } : {}),
      },
      select: {
        id: true,
        nombre: true,
        rol: true,
        niveles: { select: { nivel: true } },
      },
      orderBy: { nombre: 'asc' },
    });

    const items = [];
    for (const tecnico of tecnicos) {
      const tickets = await this.prisma.ticket.findMany({
        where: {
          deletedAt: null,
          responsableId: tecnico.id,
          OR: [
            { estado: { in: ['VALIDACION', 'RESUELTO', 'CERRADO', 'CERRADO_CON_ACTA', 'CERRADO_SIN_FIRMA'] } },
            { fechaResolucion: { not: null } },
            { fechaCierre: { not: null } },
          ],
        },
        orderBy: [{ fechaCierre: 'desc' }, { fechaResolucion: 'desc' }, { fechaCreacion: 'desc' }],
        take: 80,
        select: {
          id: true,
          numero: true,
          titulo: true,
          estado: true,
          nivel: true,
          solucionAplicada: true,
          equipoNombre: true,
          equipoSerial: true,
          fechaCreacion: true,
          fechaResolucion: true,
          fechaCierre: true,
          calificacion: true,
          solicitante: { select: { nombre: true } },
          historial: {
            orderBy: { fecha: 'asc' },
            include: { usuario: { select: { nombre: true } } },
          },
          mensajes: {
            where: { autorTipo: { in: ['TECNICO', 'AGENTE_IA', 'SISTEMA'] } },
            orderBy: { fecha: 'asc' },
            take: 20,
            select: { contenido: true, fecha: true, autorTipo: true },
          },
          escalamientos: {
            orderBy: { fecha: 'asc' },
            select: { nivelOrigen: true, nivelDestino: true, motivo: true, fecha: true },
          },
        },
      });

      items.push({
        tecnico: {
          id: tecnico.id,
          nombre: tecnico.nombre,
          rol: tecnico.rol,
          niveles: tecnico.niveles.map((item) => item.nivel),
        },
        total: tickets.length,
        tickets: tickets.map((ticket) => ({
          id: ticket.id,
          numero: ticket.numero,
          titulo: ticket.titulo,
          estado: ticket.estado,
          estadoNombre: ESTADO_TICKET[ticket.estado as keyof typeof ESTADO_TICKET] ?? ticket.estado,
          nivel: ticket.nivel,
          solicitante: ticket.solicitante.nombre,
          equipoNombre: ticket.equipoNombre,
          equipoSerial: ticket.equipoSerial,
          solucionAplicada: ticket.solucionAplicada,
          calificacion: ticket.calificacion,
          fechaCreacion: ticket.fechaCreacion,
          fechaResolucion: ticket.fechaResolucion,
          fechaCierre: ticket.fechaCierre,
          respuestas: ticket.mensajes.map((mensaje) => ({
            fecha: mensaje.fecha,
            contenido: mensaje.contenido,
            autorTipo: mensaje.autorTipo,
          })),
          escalamientos: ticket.escalamientos.map((fila) => ({
            fecha: fila.fecha,
            de: fila.nivelOrigen,
            a: fila.nivelDestino,
            motivo: fila.motivo,
          })),
          linea: ticket.historial.map((fila) => ({
            fecha: fila.fecha,
            tipo: fila.tipo,
            etiqueta: ETIQUETA_EVENTO[fila.tipo] || fila.tipo,
            quien: fila.usuario?.nombre ?? 'Sistema',
            narracion: narrarEvento(fila.tipo, fila.datosNuevos),
          })),
        })),
      });
    }

    return { items };
  }
}

@Controller('api/reportes')
@UseGuards(SesionGuard, PermisoGuard)
export class ReportesController {
  constructor(private readonly reportes: ReportesService) {}

  @Get('servicio')
  @CualquierPermiso('reportes.ver')
  servicio() {
    return this.reportes.resumen();
  }

  @Get('trazabilidad')
  @CualquierPermiso('reportes.ver')
  trazabilidad(@Query('numero') numero?: string) {
    return this.reportes.trazabilidadPorNumero(numero ?? '');
  }

  @Get('tecnicos')
  @CualquierPermiso('reportes.ver')
  tecnicos(@Query('tecnicoId') tecnicoId?: string) {
    return this.reportes.atencionesPorTecnico(tecnicoId || undefined);
  }
}

@Module({
  imports: [AuthModule],
  controllers: [ReportesController],
  providers: [ReportesService],
})
export class ReportesModule {}
