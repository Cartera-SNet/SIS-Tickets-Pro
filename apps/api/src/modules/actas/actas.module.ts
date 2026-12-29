import { ESTADO_TICKET } from '@sis/shared';
import { Body, Controller, Get, HttpException, HttpStatus, Injectable, Module, Post, UseGuards } from '@nestjs/common';
import { IsBoolean, IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AuthModule } from '../auth/auth.module';
import { CualquierPermiso, PermisoGuard } from '../auth/permiso.guard';
import { sedeDeAlcance } from '../auth/alcance-empresa';
import { dondeActas, dondeVistaActa, vistaActaValida } from './alcance-actas';
import { dondeTickets, type Principal, type RolAcceso } from '../auth/reglas-acceso';
import { SesionGuard } from '../auth/sesion.guard';
import { ConfiguracionModule } from '../configuracion/configuracion.module';
import { ConfiguracionService } from '../configuracion/configuracion.service';
import { AvisosService } from '../notificaciones/avisos.service';
import { NotificacionesModule } from '../notificaciones/notificaciones.module';
import { TiempoRealGateway } from '../notificaciones/tiempo-real.gateway';
import { ESTADOS_EN_VALIDACION, type EstadoTicket } from '../tickets/maquina-estados';
import { esEquipoDeActas, motivoSinActa, motivoSinVersion, puedeGenerarActa } from './ciclo-acta';
import { Req } from '@nestjs/common';
import type { Request } from 'express';
import { FirmaController, PublicoController } from './firma.controller';
import { FirmaService } from './firma.service';
import { armarBloques, armarChequeo } from './bloques';
import { horasRestantes } from './firma-reglas';

class GenerarActaDto {
  @IsOptional()
  @IsUUID()
  ticketId?: string;

  @IsOptional()
  @IsUUID()
  ordenId?: string;

  @IsString()
  @MinLength(4)
  @MaxLength(2000)
  diagnostico!: string;

  @IsString()
  @MinLength(4)
  @MaxLength(2000)
  actividades!: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  repuestos?: string;

  @IsString()
  @MinLength(3)
  @MaxLength(200)
  estadoFinal!: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  observaciones?: string;

  @IsOptional()
  @IsBoolean()
  nuevaVersion?: boolean;
}

@Injectable()
export class ActasService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly avisos: AvisosService,
    private readonly tiempo: TiempoRealGateway,
    private readonly configuracion: ConfiguracionService,
  ) {}

  async generar(actor: Principal, entrada: GenerarActaDto) {
    if (!esEquipoDeActas(actor.rol)) {
      throw new HttpException(
        { code: 'forbidden', message: 'El acta la genera el técnico o un administrador.' },
        HttpStatus.FORBIDDEN,
      );
    }
    if (Boolean(entrada.ticketId) === Boolean(entrada.ordenId)) {
      throw new HttpException(
        { code: 'validation_error', message: 'Indica el ticket o la orden, solo uno.' },
        HttpStatus.BAD_REQUEST,
      );
    }
    if (entrada.ticketId) {
      return this.desdeTicket(actor, entrada.ticketId, entrada);
    }
    return this.desdeOrden(actor, entrada.ordenId!, entrada);
  }

  async listar(actor: Principal, texto?: string, empresaElegida?: string, ver?: string) {
    const horasPlazo = await this.configuracion.numero('plazo_cierre_sin_firma_horas', 48);
    const q = texto?.trim();
    const vista = vistaActaValida(ver);
    const base = dondeActas(actor, empresaElegida) as Prisma.ActaWhereInput;
    const alcance: Prisma.ActaWhereInput = vista ? { AND: [base, dondeVistaActa(vista, actor.id)] } : base;
    const encontradas = await this.prisma.acta.findMany({
      where: q
        ? {
            AND: [
              alcance,
              {
                OR: [
                  { numero: { contains: q, mode: 'insensitive' } },
                  { ticket: { numero: { contains: q, mode: 'insensitive' } } },
                  { orden: { numero: { contains: q, mode: 'insensitive' } } },
                ],
              },
            ],
          }
        : alcance,
      orderBy: { createdAt: 'desc' },
      take: vista ? 500 : 40,
      select: {
        id: true,
        numero: true,
        version: true,
        estado: true,
        createdAt: true,
        hash: true,
        ticket: { select: { numero: true, estado: true } },
        orden: { select: { numero: true, estado: true } },
        firmas: { select: { rol: true, resultado: true, fecha: true } },
      },
    });
    const origenes = new Set<string>();
    const filas =
      vista === 'rechazadas'
        ? encontradas.filter((fila) => {
            const origen = fila.ticket?.numero ?? fila.orden?.numero ?? fila.id;
            if (origenes.has(origen)) return false;
            origenes.add(origen);
            return true;
          })
        : encontradas;
    const ahora = new Date();
    return filas.map((fila) => {
      const tecnico = fila.firmas.find((firma) => firma.rol === 'TECNICO' && firma.resultado === 'FIRMO');
      const desde = tecnico?.fecha ?? fila.createdAt;
      return {
        id: fila.id,
        numero: fila.numero,
        version: fila.version,
        estado: fila.estado,
        createdAt: fila.createdAt,
        sellada: Boolean(fila.hash),
        ticket: fila.ticket,
        orden: fila.orden,
        plazoRestanteHoras:
          fila.estado === 'PENDIENTE_DE_FIRMA' ? horasRestantes(desde, ahora, horasPlazo) : 0,
      };
    });
  }

  private async desdeTicket(actor: Principal, ticketId: string, entrada: GenerarActaDto) {
    const ticket = await this.prisma.ticket.findFirst({
      where: { id: ticketId, ...(dondeTickets(actor) as Prisma.TicketWhereInput) },
      include: {
        solicitante: { select: { id: true, nombre: true } },
        responsable: { select: { id: true, nombre: true } },
        sede: { select: { nombre: true, empresa: { select: { nombre: true } } } },
        ubicacion: { select: { nombre: true } },
        equipo: { select: { placa: true, serial: true, tipo: true } },
        adjuntos: { select: { nombre: true }, orderBy: { createdAt: 'asc' } },
        historial: { where: { tipo: 'confirmacion' }, orderBy: { fecha: 'desc' }, take: 1 },
        actas: { orderBy: { version: 'desc' }, take: 1 },
      },
    });
    if (!ticket) {
      throw new HttpException({ code: 'not_found', message: 'No se encontró el ticket.' }, HttpStatus.NOT_FOUND);
    }
    if (ticket.nivel === 'N1') {
      throw new HttpException(
        { code: 'conflict', message: 'Un caso de N1 se cierra con confirmación, sin acta.' },
        HttpStatus.CONFLICT,
      );
    }
    const previa = ticket.actas[0];
    const impedimento = motivoSinActa({
      estado: ticket.estado,
      responsableId: ticket.responsableId,
      previa,
      nuevaVersion: entrada.nuevaVersion,
    });
    if (impedimento) {
      throw new HttpException({ code: 'conflict', message: impedimento }, HttpStatus.CONFLICT);
    }
    if (!puedeGenerarActa(actor, ticket.responsableId)) {
      throw new HttpException(
        { code: 'forbidden', message: 'El acta la genera el técnico del caso o un administrador.' },
        HttpStatus.FORBIDDEN,
      );
    }
    const version = previa ? previa.version + 1 : 1;
    const numero = previa?.numero ?? (await this.siguiente('AC'));
    const confirmacion = ticket.historial[0];
    const origen = ticket.estado as EstadoTicket;
    const yaValidado = ESTADOS_EN_VALIDACION.has(origen);
    const fechaResolucion = yaValidado && ticket.fechaResolucion ? ticket.fechaResolucion : new Date();
    const solucionAplicada =
      yaValidado && ticket.solucionAplicada?.trim() ? ticket.solucionAplicada : entrada.actividades.trim();
    const contenido = armarBloques({
      numero,
      version,
      referencia: ticket.numero,
      ticketId: ticket.id,
      solicitante: ticket.solicitante.nombre,
      tecnico: ticket.responsable?.nombre ?? 'Sin asignar',
      empresa: ticket.sede?.empresa?.nombre ?? ticket.sede?.nombre,
      sede: ticket.sede?.nombre ?? 'Sin sede',
      ubicacion: ticket.ubicacion?.nombre ?? 'Sin ubicación',
      placa: ticket.equipoNombre ?? ticket.equipo?.placa ?? ticket.equipo?.tipo ?? null,
      serial: ticket.equipoSerial ?? ticket.equipo?.serial ?? null,
      nombreEquipo: ticket.equipoNombre ?? ticket.equipo?.tipo ?? null,
      apertura: ticket.fechaCreacion,
      atencion: ticket.responsableId ? ticket.updatedAt : null,
      solucion: fechaResolucion,
      cierre: ticket.fechaCierre,
      diagnostico: entrada.diagnostico || ticket.descripcion,
      actividades: entrada.actividades || ticket.solucionAplicada || '',
      repuestos: entrada.repuestos ?? '',
      estadoFinal: entrada.estadoFinal,
      checklist: [],
      observaciones: entrada.observaciones ?? '',
      evidencias: ticket.adjuntos.map((item) => item.nombre),
      confirmacionSolicitante:
        confirmacion && !previa
          ? `Confirmado el ${confirmacion.fecha.toISOString()}`
          : 'Pendiente de confirmación del solicitante',
    });
    const estadoTicket: EstadoTicket = 'PENDIENTE_DE_FIRMA';
    // El acta y el cambio de estado van juntos: el caso queda esperando la firma.
    const acta = await this.prisma.$transaction(async (tx) => {
      const movido = await tx.ticket.updateMany({
        where: { id: ticket.id, estado: origen, deletedAt: null },
        data: {
          estado: estadoTicket,
          solucionAplicada,
          fechaResolucion,
          asisEstado: ticket.asisEstado && ticket.asisEstado !== 'RESUELTO' ? null : undefined,
        },
      });
      if (movido.count === 0) {
        throw new HttpException(
          { code: 'conflict', message: 'El caso cambió mientras generabas el acta. Vuelve a abrirlo.' },
          HttpStatus.CONFLICT,
        );
      }
      const creada = await tx.acta.create({
        data: {
          numero,
          version,
          ticketId: ticket.id,
          contenido: contenido as unknown as Prisma.InputJsonValue,
          estado: 'PENDIENTE_DE_FIRMA',
        },
      });
      await tx.historial.create({
        data: {
          ticketId: ticket.id,
          usuarioId: actor.id,
          tipo: 'acta_generada',
          datosNuevos: { numero, version, ticketId: ticket.id },
        },
      });
      await tx.historial.create({
        data: {
          ticketId: ticket.id,
          usuarioId: actor.id,
          tipo: 'cambio_estado',
          datosPrevios: { estado: origen },
          datosNuevos: { estado: estadoTicket, origen: 'acta_generada', solucionAplicada },
        },
      });
      return creada;
    });

    await this.avisos.avisar({
      evento: 'acta_pendiente',
      usuarios: [ticket.solicitante.id],
      titulo: `Acta ${numero} pendiente de firma`,
      cuerpo: 'El documento está listo. La firma llega en el siguiente paso.',
      ticketId: ticket.id,
      enlace: `/tickets/${ticket.id}`,
      clave: () => `acta_pendiente:${acta.id}`,
    });
    const payload = {
      ticketId: ticket.id,
      actaId: acta.id,
      numero: acta.numero,
      estado: estadoTicket,
      estadoNombre: ESTADO_TICKET[estadoTicket],
    };
    this.tiempo.emitirTicket(ticket.id, 'ticket:estado', payload);
    this.tiempo.emitir(ticket.solicitante.id, 'ticket:estado', payload);
    if (ticket.responsableId) {
      this.tiempo.emitir(ticket.responsableId, 'ticket:estado', payload);
    }
    return { id: acta.id, numero, version, estado: acta.estado, contenido, ticketEstado: estadoTicket };
  }

  private async desdeOrden(actor: Principal, ordenId: string, entrada: GenerarActaDto) {
    const orden = await this.prisma.ordenPreventiva.findFirst({
      where: { id: ordenId, ...(actor.externa ? { equipo: { sedeId: sedeDeAlcance(actor)! } } : {}) },
      include: {
        equipo: { include: { sede: true, ubicacion: true, responsable: true, empresa: true } },
        plan: { select: { checklist: true } },
        actas: { orderBy: { version: 'desc' }, take: 1 },
      },
    });
    if (!orden) {
      throw new HttpException({ code: 'not_found', message: 'No se encontró la orden.' }, HttpStatus.NOT_FOUND);
    }
    const previa = orden.actas[0];
    const impedimento = motivoSinVersion(previa, entrada.nuevaVersion);
    if (impedimento) {
      throw new HttpException({ code: 'conflict', message: impedimento }, HttpStatus.CONFLICT);
    }
    if (orden.estado === 'CERRADA_CON_ACTA') {
      throw new HttpException({ code: 'conflict', message: 'Esta orden ya está cerrada.' }, HttpStatus.CONFLICT);
    }
    const version = previa ? previa.version + 1 : 1;
    const numero = previa?.numero ?? (await this.siguiente('AC-P'));
    const checklist = armarChequeo(orden.plan.checklist, orden.resultados);
    const contenido = armarBloques({
      numero,
      version,
      referencia: orden.numero,
      solicitante: orden.equipo.responsable?.nombre ?? 'Jefe del área',
      empresa: orden.equipo.empresa?.nombre ?? orden.equipo.sede?.nombre,
      sede: orden.equipo.sede?.nombre ?? 'Sin sede',
      ubicacion: orden.equipo.ubicacion?.nombre ?? 'Sin ubicación',
      placa: orden.equipo.placa,
      serial: orden.equipo.serial,
      apertura: orden.createdAt,
      // El acta se genera al terminar la revisión: esa es la fecha de solución.
      solucion: orden.estado === 'PENDIENTE_DE_FIRMA' ? orden.updatedAt : null,
      diagnostico: entrada.diagnostico,
      actividades: entrada.actividades,
      repuestos: entrada.repuestos ?? '',
      estadoFinal: entrada.estadoFinal,
      checklist,
      observaciones: entrada.observaciones ?? '',
    });
    const acta = await this.prisma.acta.create({
      data: {
        numero,
        version,
        ordenId: orden.id,
        contenido: contenido as unknown as Prisma.InputJsonValue,
        estado: 'PENDIENTE_DE_FIRMA',
      },
    });
    if (orden.estado !== 'PENDIENTE_DE_FIRMA') {
      await this.prisma.ordenPreventiva.update({
        where: { id: orden.id },
        data: { estado: 'PENDIENTE_DE_FIRMA' },
      });
    }
    await this.prisma.historial.create({
      data: {
        ordenId: orden.id,
        usuarioId: actor.id,
        tipo: 'acta_generada',
        datosNuevos: { numero, version, ordenEstado: 'PENDIENTE_DE_FIRMA' },
      },
    });
    return { id: acta.id, numero, version, estado: acta.estado, contenido, ordenEstado: 'PENDIENTE_DE_FIRMA' };
  }

  private async siguiente(prefijo: string): Promise<string> {
    return this.prisma.$transaction(async (tx) => {
      await tx.consecutivo.upsert({ where: { prefijo }, update: {}, create: { prefijo, valor: 0 } });
      const fila = await tx.consecutivo.update({ where: { prefijo }, data: { valor: { increment: 1 } } });
      const base = prefijo === 'AC-P' ? 'AC-P' : 'AC';
      return `${base}-${String(fila.valor).padStart(4, '0')}`;
    });
  }
}

@Controller('api/actas')
@UseGuards(SesionGuard, PermisoGuard)
export class ActasController {
  constructor(private readonly actas: ActasService) {}

  @Get()
  @CualquierPermiso('actas.firmar', 'reportes.ver')
  listar(@Req() peticion: Request) {
    const q = typeof peticion.query.q === 'string' ? peticion.query.q : undefined;
    const sede = typeof peticion.query.sede === 'string' ? peticion.query.sede : undefined;
    const usuario = peticion.usuario!;
    return this.actas.listar(
      {
        id: usuario.id,
        rol: usuario.rol as RolAcceso,
        sedeId: usuario.sedeId,
        niveles: usuario.niveles,
        externa: usuario.externa,
      },
      q,
      sede,
      typeof peticion.query.ver === 'string' ? peticion.query.ver : undefined,
    );
  }

  @Post()
  @CualquierPermiso('tickets.resolver', 'preventivo.ejecutar')
  generar(@Req() peticion: Request, @Body() cuerpo: GenerarActaDto) {
    const usuario = peticion.usuario!;
    return this.actas.generar(
      {
        id: usuario.id,
        rol: usuario.rol as RolAcceso,
        sedeId: usuario.sedeId,
        niveles: usuario.niveles,
        externa: usuario.externa,
      },
      cuerpo,
    );
  }
}

@Module({
  imports: [AuthModule, NotificacionesModule, ConfiguracionModule],
  controllers: [ActasController, FirmaController, PublicoController],
  providers: [ActasService, FirmaService],
  exports: [ActasService],
})
export class ActasModule {}
