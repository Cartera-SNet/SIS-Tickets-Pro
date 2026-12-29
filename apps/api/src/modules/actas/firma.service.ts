import { quitarFondoBlanco } from './firma-imagen';
import { ESTADO_TICKET } from '@sis/shared';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { HttpException, HttpStatus, Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import type { Request } from 'express';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { ReposoService } from '../reposo/reposo.service';
import { empresaDe, sedeDeAlcance } from '../auth/alcance-empresa';
import { deActa } from '../auth/ambito';
import { codigoSeis, hashToken, tokenOpaco } from '../auth/cripto';
import type { Principal } from '../auth/reglas-acceso';
import { ConfiguracionService } from '../configuracion/configuracion.service';
import { puedeTransicionar, type EstadoTicket } from '../tickets/maquina-estados';
import { AvisosService } from '../notificaciones/avisos.service';
import { TiempoRealGateway } from '../notificaciones/tiempo-real.gateway';
import { estaCerrado } from '../tickets/bandeja';
import type { BloquesActa } from './bloques';
import { actaAdmiteFirma, esEquipoDeActas, invalidarFirmas, motivoSinActa, puedeGenerarActa } from './ciclo-acta';
import {
  HORAS_ENLACE,
  MAX_INTENTOS_CODIGO,
  MINUTOS_CODIGO,
  codigoVerificacion,
  enlaceSirve,
  evaluarCodigo,
  hashDocumento,
  plazoFirmaVencido,
  recordatoriosDebidos,
} from './firma-reglas';
import { construirPdf } from './pdf-acta';

const DIRECTORIO = join(process.env.STORAGE_DIR ?? join(process.cwd(), 'storage'), 'actas');

type ActaCargada = Prisma.ActaGetPayload<{
  include: {
    firmas: { include: { firmante: { select: { nombre: true } } } };
    ticket: { include: { solicitante: true } };
    orden: { include: { equipo: { include: { responsable: true } } } };
  };
}>;

@Injectable()
export class FirmaService implements OnModuleInit, OnModuleDestroy {
  private reloj: NodeJS.Timeout | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly avisos: AvisosService,
    private readonly reposo: ReposoService,
    private readonly configuracion: ConfiguracionService,
    private readonly tiempo: TiempoRealGateway,
  ) {}

  onModuleInit(): void {
    this.reloj = setInterval(() => {
      // Mientras la app descansa no se consulta la base: al despertar se ponen al día los recordatorios.
      if (this.reposo.estaDormido()) {
        return;
      }
      void this.recordar().catch(() => undefined);
    }, 60_000);
    this.reloj.unref?.();
  }

  onModuleDestroy(): void {
    if (this.reloj) {
      clearInterval(this.reloj);
    }
  }

  async firmarTecnico(actor: Principal, actaId: string, imagen: string | undefined, peticion: Request) {
    await this.asegurarEmpresa(actor, actaId);
    const acta = await this.cargar(actaId);
    if (acta.estado !== 'PENDIENTE_DE_FIRMA') {
      throw new HttpException({ code: 'conflict', message: 'Esta acta ya no admite firma.' }, HttpStatus.CONFLICT);
    }
    if (acta.firmas.some((firma) => firma.rol === 'TECNICO' && firma.resultado === 'FIRMO')) {
      throw new HttpException({ code: 'conflict', message: 'El técnico ya firmó.' }, HttpStatus.CONFLICT);
    }
    if (actor.rol === 'SOLICITANTE') {
      throw new HttpException({ code: 'forbidden', message: 'El técnico firma primero con su sesión.' }, HttpStatus.FORBIDDEN);
    }
    if (!actaAdmiteFirma(acta)) {
      throw new HttpException(
        {
          code: 'conflict',
          message:
            acta.ticket?.deletedAt || (acta.ticket && estaCerrado(acta.ticket.estado))
              ? 'El caso de esta acta ya está cerrado.'
              : 'Primero pasa el caso a validación.',
        },
        HttpStatus.CONFLICT,
      );
    }
    await this.esperarFirma(acta);
    await this.prisma.firma.create({
      data: {
        actaId,
        firmanteId: actor.id,
        rol: 'TECNICO',
        metodo: 'SESION_WEB',
        imagen: this.imagen(imagen),
        dispositivo: peticion.header('user-agent')?.slice(0, 240) ?? null,
        ip: peticion.ip,
        resultado: 'FIRMO',
      },
    });
    await this.historial(acta, actor.id, 'firma_tecnico', { resultado: 'FIRMO' });
    return { firmadaPor: 'TECNICO' };
  }

  async pedirCodigo(actor: Principal, actaId: string) {
    await this.asegurarEmpresa(actor, actaId);
    const acta = await this.exigirTecnico(actaId);
    if (actor.rol === 'SOLICITANTE') {
      throw new HttpException({ code: 'forbidden', message: 'El técnico pide el código desde su sesión.' }, HttpStatus.FORBIDDEN);
    }
    const destino = this.solicitante(acta);
    const codigo = codigoSeis();
    await this.prisma.codigoFirma.create({
      data: {
        usuarioId: destino.id,
        actaId,
        hash: hashToken(codigo),
        expira: new Date(Date.now() + MINUTOS_CODIGO * 60_000),
      },
    });
    await this.avisos.avisar({
      evento: 'codigo_firma',
      usuarios: [destino.id],
      titulo: `Código del acta ${acta.numero}`,
      cuerpo: `Tu código es ${codigo}. Vence en 5 minutos.`,
    });
    return {
      enviado: true,
      codigoPrueba: (process.env.WHATSAPP_MODE ?? 'mock') === 'mock' ? codigo : undefined,
    };
  }

  async firmarSolicitante(actor: Principal, actaId: string, codigo: string, imagen: string | undefined, peticion: Request) {
    await this.asegurarEmpresa(actor, actaId);
    const acta = await this.exigirTecnico(actaId);
    if (actor.id === this.solicitante(acta).id) {
      throw new HttpException(
        { code: 'forbidden', message: 'El técnico no puede firmar por el solicitante. El código lo digita la otra persona.' },
        HttpStatus.FORBIDDEN,
      );
    }
    await this.consumirCodigo(actaId, codigo);
    return this.cerrarSegundaFirma(acta, 'DISPOSITIVO_TECNICO', imagen, peticion);
  }

  async rechazarConCodigo(actor: Principal, actaId: string, codigo: string, motivo: string, peticion: Request) {
    await this.asegurarEmpresa(actor, actaId);
    const acta = await this.exigirTecnico(actaId);
    if (actor.id === this.solicitante(acta).id) {
      throw new HttpException({ code: 'forbidden', message: 'El técnico no puede rechazar por el solicitante.' }, HttpStatus.FORBIDDEN);
    }
    this.motivo(motivo);
    await this.consumirCodigo(actaId, codigo);
    return this.rechazar(acta, motivo, 'DISPOSITIVO_TECNICO', peticion);
  }

  async crearEnlace(actor: Principal, actaId: string) {
    await this.asegurarEmpresa(actor, actaId);
    const acta = await this.exigirTecnico(actaId);
    if (actor.rol === 'SOLICITANTE') {
      throw new HttpException({ code: 'forbidden', message: 'El enlace lo genera el técnico.' }, HttpStatus.FORBIDDEN);
    }
    const destino = this.solicitante(acta);
    const token = tokenOpaco();
    const horasEnlace = await this.configuracion.numero('plazo_enlace_firma_horas', HORAS_ENLACE);
    // Solo vale el último enlace creado.
    await this.prisma.tokenFirma.updateMany({ where: { actaId, usado: false }, data: { usado: true } });
    await this.prisma.tokenFirma.create({
      data: {
        actaId,
        firmanteId: destino.id,
        tokenHash: hashToken(token),
        vence: new Date(Date.now() + horasEnlace * 3_600_000),
      },
    });
    const origen = process.env.WEB_ORIGIN ?? 'http://localhost:5173';
    const url = `${origen}/firmar/${token}`;
    await this.avisos.avisar({
      evento: 'acta_pendiente',
      usuarios: [destino.id],
      titulo: `Firma el acta ${acta.numero}`,
      cuerpo: `Revisa y firma el acta aquí: ${url}`,
      enlace: `/firmar/${token}`,
      clave: () => `enlace:${hashToken(token)}`,
    });
    return { url, venceHoras: horasEnlace };
  }

  async verPublico(token: string) {
    const fila = await this.token(token);
    const acta = fila.acta;
    return {
      numero: acta.numero,
      version: acta.version,
      estado: acta.estado,
      contenido: acta.contenido,
      tecnicoFirmo: acta.firmas.some((firma) => firma.rol === 'TECNICO' && firma.resultado === 'FIRMO'),
    };
  }

  async firmarPublico(token: string, imagen: string | undefined, peticion: Request) {
    const fila = await this.token(token);
    if (!fila.acta.firmas.some((firma) => firma.rol === 'TECNICO' && firma.resultado === 'FIRMO')) {
      throw new HttpException({ code: 'conflict', message: 'El técnico firma primero.' }, HttpStatus.CONFLICT);
    }
    this.imagen(imagen);
    await this.usarToken(fila.id);
    return this.cerrarSegundaFirma(fila.acta, 'ENLACE', imagen, peticion);
  }

  async rechazarPublico(token: string, motivo: string, peticion: Request) {
    this.motivo(motivo);
    const fila = await this.token(token);
    if (!fila.acta.firmas.some((firma) => firma.rol === 'TECNICO' && firma.resultado === 'FIRMO')) {
      throw new HttpException({ code: 'conflict', message: 'El técnico firma primero.' }, HttpStatus.CONFLICT);
    }
    await this.usarToken(fila.id);
    return this.rechazar(fila.acta, motivo, 'ENLACE', peticion);
  }

  private async usarToken(id: string) {
    const usado = await this.prisma.tokenFirma.updateMany({ where: { id, usado: false }, data: { usado: true } });
    if (usado.count === 0) {
      throw new HttpException({ code: 'not_found', message: 'El enlace ya no sirve.' }, HttpStatus.NOT_FOUND);
    }
  }

  async verificar(codigo: string) {
    const acta = await this.prisma.acta.findUnique({
      where: { codigoVerificacion: codigo.trim().toUpperCase() },
      include: { firmas: { include: { firmante: { select: { nombre: true } } } } },
    });
    if (!acta?.hash) {
      return { autentico: false };
    }
    const calculado = hashDocumento(
      acta.contenido,
      acta.firmas
        .filter((firma) => firma.resultado === 'FIRMO')
        .map((firma) => ({
          rol: firma.rol,
          metodo: firma.metodo,
          resultado: firma.resultado,
          fecha: firma.fecha.toISOString(),
        })),
    );
    if (calculado !== acta.hash) {
      return { autentico: false };
    }
    return {
      autentico: true,
      codigo: acta.codigoVerificacion,
      hash: acta.hash,
      firmas: acta.firmas
        .filter((firma) => firma.resultado === 'FIRMO')
        .map((firma) => ({
          nombre: firma.firmante.nombre,
          rol: firma.rol,
          metodo: firma.metodo,
          fecha: firma.fecha,
        })),
    };
  }

  async detalle(actor: Principal, actaId: string) {
    await this.asegurarEmpresa(actor, actaId);
    const acta = await this.cargar(actaId);
    if (actor.rol === 'SOLICITANTE') {
      const propio = acta.ticket?.solicitanteId === actor.id || acta.orden?.equipo.responsableId === actor.id;
      if (!propio) {
        throw new HttpException({ code: 'forbidden', message: 'No tienes permiso para esta acta.' }, HttpStatus.FORBIDDEN);
      }
    }
    const siguiente =
      acta.estado === 'PENDIENTE_DE_FIRMA'
        ? null
        : await this.prisma.acta.findFirst({
            where: { numero: acta.numero, version: { gt: acta.version } },
            orderBy: { version: 'desc' },
            select: { id: true, version: true },
          });
    const rechazo = acta.firmas.find((firma) => firma.resultado === 'RECHAZO');
    return {
      id: acta.id,
      numero: acta.numero,
      version: acta.version,
      estado: acta.estado,
      contenido: acta.contenido,
      codigoVerificacion: acta.codigoVerificacion,
      tienePdf: Boolean(acta.pdfRuta),
      admiteFirma: actaAdmiteFirma(acta),
      motivoRechazo: rechazo?.motivoRechazo ?? null,
      versionSiguiente: siguiente,
      puedeNuevaVersion: !siguiente && this.admiteNuevaVersion(actor, acta),
      ticket: acta.ticket ? { id: acta.ticket.id, numero: acta.ticket.numero } : null,
      orden: acta.orden ? { id: acta.orden.id, numero: acta.orden.numero } : null,
      tecnicoFirmo: acta.firmas.some((firma) => firma.rol === 'TECNICO' && firma.resultado === 'FIRMO'),
      solicitanteFirmo: acta.firmas.some((firma) => firma.rol === 'SOLICITANTE' && firma.resultado === 'FIRMO'),
      firmas: acta.firmas.map((firma) => ({
        rol: firma.rol,
        resultado: firma.resultado,
        metodo: firma.metodo,
        fecha: firma.fecha,
        firmante: firma.firmante.nombre,
        imagen: firma.imagen ? `data:image/png;base64,${quitarFondoBlanco(Buffer.from(firma.imagen)).toString('base64')}` : null,
      })),
    };
  }

  private admiteNuevaVersion(actor: Principal, acta: ActaCargada): boolean {
    if (!['FIRMA_RECHAZADA', 'CERRADO_SIN_FIRMA'].includes(acta.estado) || !esEquipoDeActas(actor.rol)) return false;
    if (acta.ticket) {
      return (
        !acta.ticket.deletedAt &&
        puedeGenerarActa(actor, acta.ticket.responsableId) &&
        !motivoSinActa({
          estado: acta.ticket.estado,
          responsableId: acta.ticket.responsableId,
          previa: acta,
          nuevaVersion: true,
        })
      );
    }
    return Boolean(acta.orden && acta.orden.estado !== 'CERRADA_CON_ACTA');
  }

  async leerPdf(actor: Principal, actaId: string): Promise<Buffer> {
    await this.asegurarEmpresa(actor, actaId);
    if (actor.rol === 'SOLICITANTE') {
      const acta = await this.cargar(actaId);
      const propio = acta.ticket?.solicitanteId === actor.id || acta.orden?.equipo.responsableId === actor.id;
      if (!propio) {
        throw new HttpException({ code: 'forbidden', message: 'No tienes permiso para esta acta.' }, HttpStatus.FORBIDDEN);
      }
    }
    const acta = await this.prisma.acta.findUnique({ where: { id: actaId } });
    if (!acta?.pdfRuta) {
      throw new HttpException({ code: 'not_found', message: 'El PDF se genera cuando las dos partes firman.' }, HttpStatus.NOT_FOUND);
    }
    return readFile(acta.pdfRuta);
  }

  async recordar(ahora = new Date()): Promise<{ enviados: number; cerradas: number }> {
    const horasPlazo = await this.configuracion.numero('plazo_cierre_sin_firma_horas', 48);
    const actas = await this.prisma.acta.findMany({
      where: { estado: 'PENDIENTE_DE_FIRMA' },
      include: {
        firmas: true,
        ticket: { select: { id: true, estado: true, solicitanteId: true, solucionAplicada: true, deletedAt: true } },
        orden: { include: { equipo: { select: { responsableId: true } } } },
      },
    });
    let enviados = 0;
    let cerradas = 0;
    for (const acta of actas) {
      // Un acta pendiente de un caso cerrado o borrado ya no tiene a quién esperar.
      if (acta.ticket && (acta.ticket.deletedAt || estaCerrado(acta.ticket.estado))) {
        await this.prisma.acta.updateMany({
          where: { id: acta.id, estado: 'PENDIENTE_DE_FIRMA' },
          data: { estado: 'CERRADO_SIN_FIRMA' },
        });
        await invalidarFirmas(this.prisma, acta.id);
        cerradas += 1;
        continue;
      }
      if (acta.ticket && (acta.ticket.estado === 'VALIDACION' || acta.ticket.estado === 'RESUELTO')) {
        await this.mover(acta.ticket.id, acta.ticket.estado, 'PENDIENTE_DE_FIRMA', {
          estuvoEnSitio: true,
          actaFirmada: false,
          plazoFirmaVencido: false,
          solucionAplicada: acta.ticket.solucionAplicada,
        });
        acta.ticket.estado = 'PENDIENTE_DE_FIRMA';
      }
      const tecnico = acta.firmas.find((firma) => firma.rol === 'TECNICO' && firma.resultado === 'FIRMO');
      const destino = acta.ticket?.solicitanteId ?? acta.orden?.equipo.responsableId;
      if (tecnico && destino && actaAdmiteFirma(acta)) {
        const marcas = await this.prisma.historial.findMany({
          where: { tipo: { in: [`recordatorio_firma_4h:${acta.id}`, `recordatorio_firma_24h:${acta.id}`] } },
          select: { tipo: true },
        });
        const debidos = recordatoriosDebidos(tecnico.fecha, ahora, {
          h4: marcas.some((fila) => fila.tipo.startsWith('recordatorio_firma_4h')),
          h24: marcas.some((fila) => fila.tipo.startsWith('recordatorio_firma_24h')),
        });
        for (const marca of debidos) {
          await this.avisos.avisar({
            evento: 'recordatorio_firma',
            usuarios: [destino],
            titulo: `Recordatorio de firma ${marca}`,
            cuerpo: `El acta ${acta.numero} sigue pendiente.`,
            ...(acta.ticketId ? { ticketId: acta.ticketId } : {}),
            clave: () => `recordatorio_firma_${marca}:${acta.id}:${destino}`,
          });
          await this.prisma.historial.create({
            data: { ticketId: acta.ticketId, ordenId: acta.ordenId, tipo: `recordatorio_firma_${marca}:${acta.id}` },
          });
          enviados += 1;
        }
      }
      const desde = tecnico?.fecha ?? acta.createdAt;
      const segunda = acta.firmas.some((firma) => firma.rol !== 'TECNICO' && firma.resultado === 'FIRMO');
      if (!segunda && plazoFirmaVencido(desde, ahora, horasPlazo)) {
        await this.cerrarSinFirma(acta);
        cerradas += 1;
      }
    }
    return { enviados, cerradas };
  }

  private async cerrarSinFirma(acta: {
    id: string;
    numero: string;
    ticketId: string | null;
    ordenId: string | null;
    ticket: { id: string; estado: string; solucionAplicada: string | null } | null;
  }) {
    const avisos = await this.prisma.notificacion.findMany({
      where: { OR: [{ evento: { contains: acta.id } }, { titulo: { contains: acta.numero } }] },
      take: 20,
      select: { titulo: true, evento: true, entregas: { select: { canal: true, estado: true } } },
    });
    const cerrada = await this.prisma.acta.updateMany({
      where: { id: acta.id, estado: 'PENDIENTE_DE_FIRMA' },
      data: { estado: 'CERRADO_SIN_FIRMA' },
    });
    if (cerrada.count === 0) return;
    await invalidarFirmas(this.prisma, acta.id);
    if (acta.ticket) {
      let origen = acta.ticket.estado as EstadoTicket;
      if (origen === 'VALIDACION' || origen === 'RESUELTO') {
        await this.mover(acta.ticket.id, origen, 'PENDIENTE_DE_FIRMA', {
          estuvoEnSitio: true,
          actaFirmada: false,
          plazoFirmaVencido: false,
          solucionAplicada: acta.ticket.solucionAplicada,
        });
        origen = 'PENDIENTE_DE_FIRMA';
      }
      if (origen === 'PENDIENTE_DE_FIRMA') {
        await this.mover(acta.ticket.id, 'PENDIENTE_DE_FIRMA', 'CERRADO_SIN_FIRMA', {
          estuvoEnSitio: true,
          actaFirmada: false,
          plazoFirmaVencido: true,
          solucionAplicada: acta.ticket.solucionAplicada,
        });
      }
    }
    if (acta.ordenId) {
      await this.prisma.ordenPreventiva.update({
        where: { id: acta.ordenId },
        data: { estado: 'CERRADA_CON_ACTA' },
      });
    }
    await this.prisma.historial.create({
      data: {
        ticketId: acta.ticketId,
        ordenId: acta.ordenId,
        tipo: 'cierre_sin_firma',
        datosNuevos: { numero: acta.numero, avisos, ticketEstado: 'CERRADO_SIN_FIRMA' } as Prisma.InputJsonValue,
      },
    });
  }

  private async cerrarSegundaFirma(
    acta: ActaCargada,
    metodo: 'DISPOSITIVO_TECNICO' | 'ENLACE',
    imagen: string | undefined,
    peticion: Request,
  ) {
    if (acta.hash) {
      throw new HttpException(
        { code: 'conflict', message: 'El PDF sellado no se modifica. Una corrección es una versión nueva.' },
        HttpStatus.CONFLICT,
      );
    }
    this.exigirFirmable(acta);
    const destino = this.solicitante(acta);
    const trazo = this.imagen(imagen);
    await this.esperarFirma(acta);
    await this.prisma.firma.create({
      data: {
        actaId: acta.id,
        firmanteId: destino.id,
        rol: 'SOLICITANTE',
        metodo,
        imagen: trazo,
        numeroVerificado: destino.celularVerificado ? destino.celular : destino.correoNotificaciones,
        dispositivo: peticion.header('user-agent')?.slice(0, 240) ?? null,
        ip: peticion.ip,
        resultado: 'FIRMO',
      },
    });
    const firmas = await this.prisma.firma.findMany({
      where: { actaId: acta.id, resultado: 'FIRMO' },
      include: { firmante: { select: { nombre: true } } },
      orderBy: { fecha: 'asc' },
    });
    const resumen = firmas.map((firma) => ({
      rol: firma.rol,
      metodo: firma.metodo,
      resultado: firma.resultado,
      fecha: firma.fecha.toISOString(),
    }));
    const codigo = codigoVerificacion();
    const hash = hashDocumento(acta.contenido, resumen);
    const origen = process.env.WEB_ORIGIN ?? 'http://localhost:5173';
    const pdf = await construirPdf({
      bloques: acta.contenido as BloquesActa,
      firmas: firmas.map((firma) => ({
        nombre: firma.firmante.nombre,
        rol: firma.rol,
        metodo: firma.metodo,
        fecha: firma.fecha.toISOString(),
        imagen: firma.imagen ? quitarFondoBlanco(Buffer.from(firma.imagen)) : null,
      })),
      codigo,
      hash,
      urlVerificacion: `${origen}/verificar?codigo=${codigo}`,
    });
    await mkdir(DIRECTORIO, { recursive: true });
    const ruta = join(DIRECTORIO, `${acta.id}.pdf`);
    await writeFile(ruta, pdf);
    await this.prisma.acta.update({
      where: { id: acta.id },
      data: { estado: 'CERRADO_CON_ACTA', codigoVerificacion: codigo, hash, pdfRuta: ruta },
    });
    await invalidarFirmas(this.prisma, acta.id);
    if (acta.ticket) {
      await this.mover(acta.ticket.id, 'PENDIENTE_DE_FIRMA', 'CERRADO_CON_ACTA', {
        estuvoEnSitio: true,
        actaFirmada: true,
        plazoFirmaVencido: false,
        solucionAplicada: acta.ticket.solucionAplicada,
      });
    }
    if (acta.ordenId) {
      await this.prisma.ordenPreventiva.update({
        where: { id: acta.ordenId },
        data: { estado: 'CERRADA_CON_ACTA' },
      });
    }
    await this.historial(acta, destino.id, 'acta_cerrada', { codigo, hash, ticketEstado: 'CERRADO_CON_ACTA' });
    const tecnicosDelActa = acta.firmas.filter((firma) => firma.rol === 'TECNICO').map((firma) => firma.firmanteId);
    const adminsActa = await this.avisos.idsAdministradores(
      [destino.id, ...tecnicosDelActa],
      acta.ticket?.sedeId,
      empresaDe(acta.ticket ?? acta.orden?.equipo),
    );
    await this.avisos.avisar({
      evento: 'acta_cerrada',
      usuarios: [destino.id, ...tecnicosDelActa, ...adminsActa],
      titulo: `Acta ${acta.numero} firmada`,
      cuerpo: `Código de verificación ${codigo}.`,
      ...(acta.ticketId ? { ticketId: acta.ticketId } : {}),
      clave: (usuarioId) => `acta_cerrada:${acta.id}:${usuarioId}`,
    });
    return { numero: acta.numero, codigo, hash };
  }

  private async rechazar(acta: ActaCargada, motivo: string, metodo: 'DISPOSITIVO_TECNICO' | 'ENLACE', peticion: Request) {
    this.exigirFirmable(acta);
    const destino = this.solicitante(acta);
    await this.esperarFirma(acta);
    const rechazada = await this.prisma.acta.updateMany({
      where: { id: acta.id, estado: 'PENDIENTE_DE_FIRMA' },
      data: { estado: 'FIRMA_RECHAZADA' },
    });
    if (rechazada.count === 0) {
      throw new HttpException({ code: 'conflict', message: 'Esta acta ya no admite firma.' }, HttpStatus.CONFLICT);
    }
    await invalidarFirmas(this.prisma, acta.id);
    await this.prisma.firma.create({
      data: {
        actaId: acta.id,
        firmanteId: destino.id,
        rol: 'SOLICITANTE',
        metodo,
        motivoRechazo: motivo.trim(),
        dispositivo: peticion.header('user-agent')?.slice(0, 240) ?? null,
        ip: peticion.ip,
        resultado: 'RECHAZO',
      },
    });
    if (acta.ticket) {
      await this.mover(acta.ticket.id, 'PENDIENTE_DE_FIRMA', 'FIRMA_RECHAZADA', {
        estuvoEnSitio: true,
        actaFirmada: false,
        plazoFirmaVencido: false,
        motivo,
        solucionAplicada: acta.ticket.solucionAplicada,
      });
      await this.mover(acta.ticket.id, 'FIRMA_RECHAZADA', 'EN_SITIO', {
        estuvoEnSitio: true,
        actaFirmada: false,
        plazoFirmaVencido: false,
        solucionAplicada: acta.ticket.solucionAplicada,
      });
    }
    if (acta.ordenId) {
      await this.prisma.ordenPreventiva.update({ where: { id: acta.ordenId }, data: { estado: 'EN_EJECUCION' } });
    }
    await this.historial(acta, destino.id, 'firma_rechazada', { motivo: motivo.trim() });
    // Antes nadie se enteraba: el técnico y los administradores reciben el aviso al instante.
    const tecnicos = acta.firmas.filter((firma) => firma.rol === 'TECNICO').map((firma) => firma.firmanteId);
    if (acta.ticket?.responsableId) tecnicos.push(acta.ticket.responsableId);
    const admins = await this.avisos.idsAdministradores(
      [destino.id],
      acta.ticket?.sedeId ?? acta.orden?.equipo.sedeId,
      empresaDe(acta.ticket ?? acta.orden?.equipo),
    );
    await this.avisos
      .avisar({
        evento: 'firma_rechazada',
        usuarios: [...new Set([...tecnicos, ...admins])],
        titulo: `Firma rechazada en el acta ${acta.numero}`,
        cuerpo: `El solicitante no aceptó la firma. Motivo: ${motivo.trim().slice(0, 140)}. Corrige y crea una versión nueva del acta.`,
        ...(acta.ticket ? { ticketId: acta.ticket.id } : {}),
        enlace: `/actas/${acta.id}`,
        clave: (usuarioId) => `firma_rechazada:${acta.id}:${usuarioId}:${Date.now()}`,
      })
      .catch(() => undefined);
    return { estado: 'EN_SITIO', motivo: motivo.trim() };
  }

  private async consumirCodigo(actaId: string, codigo: string) {
    const fila = await this.prisma.codigoFirma.findFirst({ where: { actaId }, orderBy: { expira: 'desc' } });
    if (!fila) {
      throw new HttpException({ code: 'conflict', message: 'Pide primero el código de 6 dígitos.' }, HttpStatus.CONFLICT);
    }
    const decision = evaluarCodigo({
      hashGuardado: fila.hash,
      hashRecibido: hashToken(codigo),
      expira: fila.expira,
      intentos: fila.intentos,
      ahora: new Date(),
    });
    if (decision !== 'ok') {
      if (decision === 'incorrecto') {
        await this.prisma.codigoFirma.update({ where: { id: fila.id }, data: { intentos: { increment: 1 } } });
      }
      const mensaje =
        decision === 'agotado'
          ? 'Se agotaron los intentos del código.'
          : decision === 'vencido'
            ? 'El código venció. Pide otro.'
            : 'El código no coincide.';
      throw new HttpException({ code: 'conflict', message: mensaje }, HttpStatus.CONFLICT);
    }
    await this.prisma.codigoFirma.update({ where: { id: fila.id }, data: { intentos: MAX_INTENTOS_CODIGO } });
  }

  private async exigirTecnico(actaId: string): Promise<ActaCargada> {
    const acta = await this.cargar(actaId);
    if (!acta.firmas.some((firma) => firma.rol === 'TECNICO' && firma.resultado === 'FIRMO')) {
      throw new HttpException({ code: 'conflict', message: 'El técnico firma primero.' }, HttpStatus.CONFLICT);
    }
    this.exigirFirmable(acta);
    return acta;
  }

  private exigirFirmable(acta: ActaCargada) {
    if (!actaAdmiteFirma(acta)) {
      throw new HttpException({ code: 'conflict', message: 'Esta acta ya no admite firma.' }, HttpStatus.CONFLICT);
    }
  }

  /** Actas antiguas: si el caso seguía en validación, pasa a esperar la firma. */
  private async esperarFirma(acta: ActaCargada) {
    if (!acta.ticket || acta.ticket.estado === 'PENDIENTE_DE_FIRMA') return;
    await this.mover(acta.ticket.id, acta.ticket.estado, 'PENDIENTE_DE_FIRMA', {
      estuvoEnSitio: true,
      actaFirmada: false,
      plazoFirmaVencido: false,
      solucionAplicada: acta.ticket.solucionAplicada,
    });
    acta.ticket.estado = 'PENDIENTE_DE_FIRMA';
  }

  private async token(valor: string) {
    const fila = await this.prisma.tokenFirma.findUnique({
      where: { tokenHash: hashToken(valor) },
      include: {
        acta: {
          include: {
            firmas: { include: { firmante: { select: { nombre: true } } } },
            ticket: { include: { solicitante: true } },
            orden: { include: { equipo: { include: { responsable: true } } } },
          },
        },
      },
    });
    if (!fila || !enlaceSirve(fila.vence, fila.usado, new Date())) {
      throw new HttpException({ code: 'not_found', message: 'El enlace ya no sirve.' }, HttpStatus.NOT_FOUND);
    }
    if (!actaAdmiteFirma(fila.acta)) {
      await invalidarFirmas(this.prisma, fila.acta.id);
      throw new HttpException({ code: 'not_found', message: 'El enlace ya no sirve.' }, HttpStatus.NOT_FOUND);
    }
    return fila;
  }

  private solicitante(acta: ActaCargada) {
    const persona = acta.ticket?.solicitante ?? acta.orden?.equipo.responsable;
    if (!persona) {
      throw new HttpException({ code: 'conflict', message: 'El acta no tiene segundo firmante.' }, HttpStatus.CONFLICT);
    }
    return persona;
  }

  /** Cada quien toca solo las actas de su empresa (externos) o de las sedes que maneja (administradores del grupo). */
  private async asegurarEmpresa(actor: Principal, actaId: string): Promise<void> {
    const ambito = sedeDeAlcance(actor);
    if (!ambito) return;
    const propia = await this.prisma.acta.findFirst({
      where: { AND: [{ id: actaId }, deActa(ambito)] },
      select: { id: true },
    });
    if (!propia) {
      throw new HttpException({ code: 'not_found', message: 'No se encontró el acta.' }, HttpStatus.NOT_FOUND);
    }
  }

  private async cargar(actaId: string): Promise<ActaCargada> {
    const acta = await this.prisma.acta.findUnique({
      where: { id: actaId },
      include: {
        firmas: { include: { firmante: { select: { nombre: true } } } },
        ticket: { include: { solicitante: true } },
        orden: { include: { equipo: { include: { responsable: true } } } },
      },
    });
    if (!acta) {
      throw new HttpException({ code: 'not_found', message: 'No se encontró el acta.' }, HttpStatus.NOT_FOUND);
    }
    return acta;
  }

  private async mover(
    ticketId: string,
    origen: string,
    destino: EstadoTicket,
    contexto: { estuvoEnSitio: boolean; actaFirmada: boolean; plazoFirmaVencido: boolean; solucionAplicada?: string | null; motivo?: string },
  ) {
    const decision = puedeTransicionar(origen as EstadoTicket, destino, contexto);
    if (!decision.ok) {
      throw new HttpException({ code: 'conflict', message: decision.mensaje }, HttpStatus.CONFLICT);
    }
    const cierra = destino === 'CERRADO_CON_ACTA' || destino === 'CERRADO_SIN_FIRMA';
    const reabre = destino === 'EN_SITIO' || destino === 'REABIERTO';
    await this.prisma.ticket.update({
      where: { id: ticketId },
      data: {
        estado: destino,
        fechaCierre: cierra ? new Date() : reabre ? null : undefined,
        fechaResolucion: reabre ? null : undefined,
      },
    });
    await this.prisma.historial.create({
      data: {
        ticketId,
        tipo: 'cambio_estado',
        datosPrevios: { estado: origen },
        datosNuevos: { estado: destino },
      },
    });
    const payload = {
      ticketId,
      estado: destino,
      estadoNombre: ESTADO_TICKET[destino],
    };
    this.tiempo.emitirTicket(ticketId, 'ticket:estado', payload);
  }

  private async historial(acta: { id: string; ticketId: string | null; ordenId: string | null }, usuarioId: string, tipo: string, datos: object) {
    await this.prisma.historial.create({
      data: {
        ticketId: acta.ticketId,
        ordenId: acta.ordenId,
        usuarioId,
        tipo,
        datosNuevos: datos as Prisma.InputJsonValue,
      },
    });
  }

  private motivo(valor: string) {
    if (!valor?.trim() || valor.trim().length < 4) {
      throw new HttpException({ code: 'validation_error', message: 'El rechazo exige un motivo.' }, HttpStatus.BAD_REQUEST);
    }
  }

  private imagen(valor: string | undefined) {
    if (!valor) {
      return null;
    }
    const limpio = valor.replace(/^data:image\/\w+;base64,/, '');
    const buffer = Buffer.from(limpio, 'base64');
    if (buffer.length < 8 || buffer.length > 150_000) {
      throw new HttpException({ code: 'validation_error', message: 'La firma dibujada no es válida.' }, HttpStatus.BAD_REQUEST);
    }
    const limpia = quitarFondoBlanco(buffer);
    const copia = new ArrayBuffer(limpia.length);
    new Uint8Array(copia).set(limpia);
    return new Uint8Array(copia) as Uint8Array<ArrayBuffer>;
  }
}
