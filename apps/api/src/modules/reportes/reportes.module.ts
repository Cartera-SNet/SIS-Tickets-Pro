import { Controller, Get, Injectable, Module, Query, Req, Res, StreamableFile, UseGuards } from '@nestjs/common';
import type { Request, Response } from 'express';
import { HttpException, HttpStatus } from '@nestjs/common';
import { ESTADO_ORDEN, ESTADO_TICKET } from '@sis/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { AuthModule } from '../auth/auth.module';
import { CualquierPermiso, PermisoGuard } from '../auth/permiso.guard';
import { SesionGuard } from '../auth/sesion.guard';
import { sedeDeAlcance, type Ambito } from '../auth/alcance-empresa';
import { deOrden, deTicket } from '../auth/ambito';
import { registrar } from '../../common/log/registro';
import { nombreDeSede } from '../inventario/coincidencias';
import { leerLogoEmpresa } from '../actas/logo-empresa';
import { construirInformeExcel } from './informe-excel';
import { type OrdenEntrada, enriquecer, medirSolicitud } from './informe-datos';
import { ESTADOS_EN_ATENCION } from '../tickets/bandeja';
import { rangoDeFechas } from './informe-fechas';

const LIMITE_INFORME = 20001;

const ETIQUETA_EVENTO: Record<string, string> = {
  equipo: 'Equipo del inventario',
  creacion: 'Creación del ticket',
  asignacion: 'Asignación',
  escalamiento: 'Escalamiento',
  cambio_estado: 'Cambio de estado',
  validacion: 'Paso a validación',
  confirmacion: 'Confirmación del solicitante',
  reapertura: 'Reapertura',
  cierre_automatico: 'Cierre automático (24 h)',
  cancelacion: 'Cancelación del ticket',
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
    case 'cancelacion':
      return [
        datos.canceladoPorNombre ? `Cancelado por ${texto(datos.canceladoPorNombre)}` : 'Ticket cancelado',
        datos.motivo ? `motivo: ${texto(datos.motivo)}` : '',
      ]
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

  async resumen(ambito?: Ambito) {
    // Los cancelados no se cuentan en ninguna cifra.
    const deEmpresa = { ...deTicket(ambito), estado: { not: 'CANCELADO' as const } };
    const porNivel = await this.prisma.ticket.groupBy({
      by: ['nivel'],
      where: { deletedAt: null, ...deEmpresa },
      _count: { _all: true },
    });
    const satisfaccion = await this.prisma.ticket.aggregate({
      where: { calificacion: { not: null }, deletedAt: null, ...deEmpresa },
      _avg: { calificacion: true },
      _count: { calificacion: true },
    });
    // Mismo universo y misma medida que el Excel de «Todo el historial».
    const casos = await this.prisma.ticket.findMany({
      where: { deletedAt: null, ...deEmpresa },
      orderBy: { fechaCreacion: 'desc' },
      take: LIMITE_INFORME,
      select: {
        estado: true,
        fechaCreacion: true,
        fechaResolucion: true,
        fechaCierre: true,
        fechaObjetivoSolucion: true,
      },
    });
    const ahora = new Date();
    const medidas = casos.map((caso) => medirSolicitud(caso, ahora));
    const horas = medidas.map((medida) => medida.horasSolucion).filter((valor): valor is number => valor !== null);
    const promedioHoras = horas.length ? Math.round((horas.reduce((a, b) => a + b, 0) / horas.length) * 10) / 10 : 0;
    const conMeta = medidas.filter((medida) => medida.cumplioAns !== null);
    const aTiempo = conMeta.filter((medida) => medida.cumplioAns).length;
    const cumplimientoAns = conMeta.length ? Math.round((aTiempo / conMeta.length) * 1000) / 10 : 0;
    const atencionesAgente = await this.prisma.conversacionIa.count({
      where: ambito ? { ticket: deTicket(ambito) } : {},
    });
    // Casos que la persona dio por resueltos con la guía de ASIS (quedan con asisEstado RESUELTO).
    const resueltosPorIa = await this.prisma.ticket.count({
      where: { deletedAt: null, asisEstado: 'RESUELTO', ...deEmpresa },
    });
    const equipos = await this.prisma.ticket.groupBy({
      by: ['equipoId'],
      where: { equipoId: { not: null }, deletedAt: null, ...deEmpresa },
      _count: { _all: true },
      orderBy: { _count: { equipoId: 'desc' } },
      take: 5,
    });
    const idsEquipo = equipos.map((fila) => fila.equipoId).filter((id): id is string => Boolean(id));
    const fichas = idsEquipo.length
      ? await this.prisma.equipo.findMany({
          where: { id: { in: idsEquipo } },
          select: { id: true, placa: true, serial: true, tipo: true, marca: true, modelo: true },
        })
      : [];
    const nombresEquipo = new Map(
      fichas.map((ficha) => [
        ficha.id,
        [ficha.placa ?? ficha.serial, [ficha.tipo, ficha.marca, ficha.modelo].filter(Boolean).join(' ')]
          .filter(Boolean)
          .join(' · '),
      ]),
    );
    return {
      porNivel: porNivel.map((fila) => ({ nivel: fila.nivel, total: fila._count._all })),
      satisfaccion: satisfaccion._avg.calificacion ?? 0,
      calificaciones: satisfaccion._count.calificacion,
      promedioHoras,
      cumplimientoAns,
      casosConMeta: conMeta.length,
      atencionesAgente,
      resueltosPorIa,
      equipos: equipos.map((fila) => ({
        equipoId: fila.equipoId,
        nombre: nombresEquipo.get(fila.equipoId ?? '') || 'Equipo',
        total: fila._count._all,
      })),
    };
  }

  async trazabilidadPorNumero(numeroRaw: string, ambito?: Ambito) {
    const numero = numeroRaw.trim().toUpperCase();
    if (!numero) {
      throw new HttpException(
        { code: 'validation_error', message: 'Indica el número del ticket.' },
        HttpStatus.BAD_REQUEST,
      );
    }
    const ticket = await this.prisma.ticket.findFirst({
      where: {
        deletedAt: null,
        ...deTicket(ambito),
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
      throw new HttpException(
        { code: 'not_found', message: `No se encontró el ticket ${numero}.` },
        HttpStatus.NOT_FOUND,
      );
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

  /** Libro de Excel con todas las solicitudes y mantenimientos del periodo, listo para que la parte administrativa lo analice. */
  async informeExcel(
    desdeTexto: string | undefined,
    hastaTexto: string | undefined,
    generadoPor: string,
    ambito?: Ambito,
  ) {
    const { desde, hasta } = rangoDeFechas(desdeTexto, hastaTexto);
    const rangoCreacion = { ...(desde ? { gte: desde } : {}), ...(hasta ? { lte: hasta } : {}) };
    const filtroFecha = desde || hasta ? rangoCreacion : undefined;
    const tickets = await this.prisma.ticket.findMany({
      where: { deletedAt: null, ...deTicket(ambito), ...(filtroFecha ? { fechaCreacion: filtroFecha } : {}) },
      orderBy: { fechaCreacion: 'desc' },
      take: LIMITE_INFORME,
      select: {
        numero: true,
        tipo: true,
        canalOrigen: true,
        titulo: true,
        descripcion: true,
        nivel: true,
        estado: true,
        equipoId: true,
        equipoNombre: true,
        equipoSerial: true,
        fechaCreacion: true,
        fechaObjetivoSolucion: true,
        fechaResolucion: true,
        fechaCierre: true,
        calificacion: true,
        solucionAplicada: true,
        categoria: { select: { nombre: true } },
        subcategoria: { select: { nombre: true } },
        prioridad: { select: { nombre: true } },
        solicitante: { select: { nombre: true, area: { select: { nombre: true } } } },
        responsable: { select: { nombre: true } },
        empresaCod: true,
        sede: { select: { nombre: true } },
        ubicacion: { select: { nombre: true } },
        equipo: { select: { placa: true, serial: true, tipo: true, marca: true, modelo: true } },
        _count: { select: { escalamientos: true } },
      },
    });
    const ordenesBd = await this.prisma.ordenPreventiva.findMany({
      where: {
        ...(filtroFecha ? { fechaProgramada: filtroFecha } : {}),
        ...deOrden(ambito),
      },
      orderBy: { fechaProgramada: 'desc' },
      take: 20000,
      select: {
        numero: true,
        estado: true,
        fechaProgramada: true,
        plan: { select: { nombre: true, tipoEquipo: true, frecuencia: true } },
        equipo: {
          select: {
            placa: true,
            serial: true,
            tipo: true,
            marca: true,
            modelo: true,
            empresaCod: true,
            sede: { select: { nombre: true } },
          },
        },
        tecnico: { select: { nombre: true } },
      },
    });
    const ahora = new Date();
    const solicitudes = tickets.map((ticket) => {
      const equipoFicha = ticket.equipo
        ? [
            ticket.equipo.placa,
            [ticket.equipo.tipo, ticket.equipo.marca, ticket.equipo.modelo].filter(Boolean).join(' '),
          ]
            .filter(Boolean)
            .join(' · ')
        : null;
      return enriquecer(
        {
          numero: ticket.numero,
          tipo: ticket.tipo,
          canal: ticket.canalOrigen,
          titulo: ticket.titulo,
          descripcion: ticket.descripcion,
          categoria: ticket.categoria?.nombre ?? null,
          subcategoria: ticket.subcategoria?.nombre ?? null,
          prioridad: ticket.prioridad?.nombre ?? null,
          nivel: ticket.nivel,
          estado: ticket.estado,
          solicitante: ticket.solicitante.nombre,
          area: ticket.solicitante.area?.nombre ?? null,
          sede: nombreDeSede(ticket) || null,
          ubicacion: ticket.ubicacion?.nombre ?? null,
          equipoId: ticket.equipoId,
          equipo: equipoFicha || ticket.equipoNombre,
          serial: ticket.equipo?.serial ?? ticket.equipoSerial,
          responsable: ticket.responsable?.nombre ?? null,
          fechaCreacion: ticket.fechaCreacion,
          fechaObjetivoSolucion: ticket.fechaObjetivoSolucion,
          fechaResolucion: ticket.fechaResolucion,
          fechaCierre: ticket.fechaCierre,
          calificacion: ticket.calificacion,
          solucion: ticket.solucionAplicada,
          escalamientos: ticket._count.escalamientos,
        },
        ahora,
      );
    });
    const ordenes: OrdenEntrada[] = ordenesBd.map((orden) => ({
      numero: orden.numero,
      plan: orden.plan.nombre,
      tipoEquipo: orden.plan.tipoEquipo,
      frecuencia: orden.plan.frecuencia,
      equipo:
        [
          orden.equipo.placa ?? orden.equipo.serial,
          [orden.equipo.tipo, orden.equipo.marca, orden.equipo.modelo].filter(Boolean).join(' '),
        ]
          .filter(Boolean)
          .join(' · ') || 'Sin identificar',
      sede: nombreDeSede(orden.equipo) || null,
      tecnico: orden.tecnico?.nombre ?? null,
      fechaProgramada: orden.fechaProgramada,
      estado: orden.estado,
    }));
    const archivo = await construirInformeExcel({
      empresa: 'Servicios Integrales en Sistemas · SIS',
      generadoPor,
      generadoEn: ahora,
      desde,
      hasta,
      solicitudes,
      ordenes,
      logo: leerLogoEmpresa('SIS'),
      nombreEstado: (codigo) => (ESTADO_TICKET as Record<string, string>)[codigo] ?? codigo,
      nombreEstadoOrden: (codigo) => (ESTADO_ORDEN as Record<string, string>)[codigo] ?? codigo,
      nombreFrecuencia: (codigo) =>
        ({ TRIMESTRAL: 'Trimestral', SEMESTRAL: 'Semestral', ANUAL: 'Anual' })[codigo as 'ANUAL'] ?? codigo,
    });
    registrar('info', 'Informe de Excel generado', {
      evento: 'informe_excel_generado',
      solicitudes: solicitudes.length,
      ordenes: ordenes.length,
      bytes: archivo.length,
      desde: desdeTexto || null,
      hasta: hastaTexto || null,
    });
    return archivo;
  }

  async atencionesPorTecnico(tecnicoId?: string, ambito?: Ambito) {
    const tecnicos = await this.prisma.usuario.findMany({
      where: {
        deletedAt: null,
        activo: true,
        rol: 'TECNICO',
        ...(tecnicoId ? { id: tecnicoId } : {}),
        // Mirando una empresa solo salen los técnicos que atendieron casos de esa empresa.
        ...(ambito ? { ticketsAsignados: { some: { ...deTicket(ambito), deletedAt: null } } } : {}),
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
          ...deTicket(ambito),
          estado: { notIn: [...ESTADOS_EN_ATENCION, 'FIRMA_RECHAZADA', 'CANCELADO'] },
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
            where: { autorTipo: { in: ['TECNICO', 'AGENTE_IA'] } },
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
  @CualquierPermiso('reportes.globales')
  servicio(@Req() peticion: Request, @Query('sede') sede?: string) {
    return this.reportes.resumen(sedeDeAlcance(peticion.usuario!, sede));
  }

  @Get('trazabilidad')
  @CualquierPermiso('reportes.globales')
  trazabilidad(@Req() peticion: Request, @Query('numero') numero?: string, @Query('sede') sede?: string) {
    return this.reportes.trazabilidadPorNumero(numero ?? '', sedeDeAlcance(peticion.usuario!, sede));
  }

  @Get('informe-excel')
  @CualquierPermiso('reportes.globales')
  async informeExcel(
    @Req() peticion: Request,
    @Res({ passthrough: true }) respuesta: Response,
    @Query('desde') desde?: string,
    @Query('hasta') hasta?: string,
    @Query('sede') sede?: string,
  ) {
    const archivo = await this.reportes.informeExcel(
      desde,
      hasta,
      peticion.usuario?.nombre ?? 'Administrador',
      sedeDeAlcance(peticion.usuario!, sede),
    );
    const hoy = new Date(Date.now() - 5 * 3600 * 1000).toISOString().slice(0, 10);
    respuesta.set({
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="Informe-Mesa-de-Ayuda-SIS-${hoy}.xlsx"`,
      'Cache-Control': 'no-store',
    });
    return new StreamableFile(archivo);
  }

  @Get('tecnicos')
  @CualquierPermiso('reportes.globales')
  tecnicos(@Req() peticion: Request, @Query('tecnicoId') tecnicoId?: string, @Query('sede') sede?: string) {
    return this.reportes.atencionesPorTecnico(tecnicoId || undefined, sedeDeAlcance(peticion.usuario!, sede));
  }
}

@Module({
  imports: [AuthModule],
  controllers: [ReportesController],
  providers: [ReportesService],
})
export class ReportesModule {}
