import { ESTADO_TICKET } from '@sis/shared';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { readFile, unlink } from 'node:fs/promises';
import { basename, extname, isAbsolute, resolve, sep } from 'node:path';
import { HttpException, HttpStatus, Injectable, StreamableFile } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { registrar } from '../../common/log/registro';
import { dondeTickets, type Principal } from '../auth/reglas-acceso';
import { prioridadPorImpacto, sumarTiempoHabil, type Unidad } from './ans';
import { ESTADOS_EN_VALIDACION, puedeTransicionar, type EstadoTicket } from './maquina-estados';
import {
  ESTADOS_CERRADOS,
  dondeAbiertos,
  dondeMios,
  dondeSinAsignar,
  dondeVencidos,
  dondeVista,
  estaCerrado,
  estaEnAtencion,
  estadoValido,
  ordenDeBandeja,
  vistaValida,
} from './bandeja';
import { validarAsignacionPorNivel, validarEscalamiento, type Nivel } from './escalamiento';
import { debeCerrarSinConfirmacion, estaPorVencer } from './vigilancia';
import {
  SEDE_INEXISTENTE,
  alcanceDeAdministrador,
  dondeEmpresaCod,
  empresaDe,
  sedeDeAlcance,
  uuidValido,
} from '../auth/alcance-empresa';
import { deEquipo, dePersona, deTicket } from '../auth/ambito';
import {
  type EmpresaParaCrear,
  elegirEmpresa,
  empresaDelTicket,
  empresasDeAtencion,
  empresasParaCrear,
  etiquetaEmpresa,
} from './empresa-atencion';

/** Empresa de Esculapio con la que la persona abrió su sesión. */
export type EmpresaDeSesion = { servidor: string | null; cod: string; nombre: string } | null;
import { ConfiguracionService } from '../configuracion/configuracion.service';
import { AvisosService } from '../notificaciones/avisos.service';
import { TiempoRealGateway } from '../notificaciones/tiempo-real.gateway';
import { AsisTicketService } from './asis-ticket.service';
import { descripcionDePersona, tituloEnMayusculas } from './asis-ticket';
import { invalidarFirmas } from '../actas/ciclo-acta';
import { dondeBuscarEquipos, dondeEquipoDetectado, nombreDeEquipo } from './equipo-ticket';

const EXTENSIONES = new Set(['.png', '.jpg', '.jpeg', '.pdf', '.txt', '.webp']);
const MAX_BYTES = 5 * 1024 * 1024;
const RUTA_NEON = 'neon';

function raizUploads() {
  return resolve(process.env.UPLOAD_DIR ?? './uploads');
}

function dentroDeUploads(absoluto: string) {
  const raiz = raizUploads();
  const normalizado = resolve(absoluto);
  return normalizado === raiz || normalizado.startsWith(`${raiz}${sep}`);
}

/** Resuelve evidencias antiguas guardadas en disco (antes de Neon). */
function resolverArchivoDisco(rutaGuardada: string, ticketId: string) {
  if (!rutaGuardada || rutaGuardada === RUTA_NEON) {
    return null;
  }
  const raiz = raizUploads();
  const candidatos: string[] = [];
  if (isAbsolute(rutaGuardada)) {
    candidatos.push(resolve(rutaGuardada));
    candidatos.push(resolve(raiz, ticketId, basename(rutaGuardada)));
  } else {
    candidatos.push(resolve(raiz, rutaGuardada));
  }
  for (const candidato of candidatos) {
    const normalizado = resolve(candidato);
    if (!dentroDeUploads(normalizado)) {
      continue;
    }
    if (existsSync(normalizado)) {
      return normalizado;
    }
  }
  return null;
}

@Injectable()
export class TicketsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly avisos: AvisosService,
    private readonly tiempo: TiempoRealGateway,
    private readonly configuracion: ConfiguracionService,
    private readonly asis: AsisTicketService,
  ) {}

  async listar(
    principal: Principal,
    limite: number,
    cursor?: string,
    filtros: {
      categoriaId?: string;
      nivel?: string;
      estado?: string;
      sedeId?: string;
      empresaCod?: string;
      canal?: string;
      q?: string;
      ver?: string;
      /** Si llega, la lista va por páginas y trae los totales. */
      pagina?: number;
      orden?: string;
      sentido?: string;
    } = {},
  ) {
    const take = Math.min(Math.max(limite, 1), 50);
    const alcance = dondeTickets(principal) as Prisma.TicketWhereInput;
    const texto = filtros.q?.trim().slice(0, 100);
    // El filtro de empresa solo puede achicar lo que la persona ve, nunca ampliarlo.
    const ambito = sedeDeAlcance(principal, filtros.sedeId);
    const sede = typeof ambito === 'string' ? ambito : ambito?.sedeId;
    const estado = estadoValido(filtros.estado);
    // Un caso cancelado deja de verse: solo lo encuentra un administrador que filtre por ese estado.
    const cancelados = principal.rol === 'ADMINISTRADOR' && estado === 'CANCELADO';
    const categoriaId = uuidValido(filtros.categoriaId);
    const nivel = ['N1', 'N2', 'N3'].includes(filtros.nivel ?? '') ? (filtros.nivel as Nivel) : undefined;
    const canal =
      filtros.canal === 'WEB' || filtros.canal === 'WHATSAPP' || filtros.canal === 'CORREO' ? filtros.canal : undefined;
    const empresa = dondeEmpresaCod(filtros.empresaCod);
    const base: Prisma.TicketWhereInput = {
      ...alcance,
      ...(categoriaId ? { categoriaId } : {}),
      ...(nivel ? { nivel } : {}),
      ...(estado ? { estado } : {}),
      ...(sede ? { sedeId: sede } : {}),
      AND: [
        ...(Array.isArray(alcance.AND) ? alcance.AND : []),
        ...(cancelados ? [] : [{ estado: { not: 'CANCELADO' as const } }]),
        ...(empresa ? [empresa] : []),
      ],
      ...(canal ? { canalOrigen: canal } : {}),
      ...(texto
        ? {
            OR: [
              { numero: { contains: texto, mode: 'insensitive' } },
              { titulo: { contains: texto, mode: 'insensitive' } },
              { categoria: { nombre: { contains: texto, mode: 'insensitive' } } },
              { responsable: { nombre: { contains: texto, mode: 'insensitive' } } },
              { actas: { some: { numero: { contains: texto, mode: 'insensitive' } } } },
            ],
          }
        : {}),
    };
    const ahora = new Date();
    const vista = vistaValida(filtros.ver);
    const con = (extra: Prisma.TicketWhereInput): Prisma.TicketWhereInput => ({ AND: [base, extra] });
    const where = vista ? con(dondeVista(vista, principal.id, ahora)) : base;
    const porPaginas = filtros.pagina !== undefined;
    const desde = porPaginas ? undefined : uuidValido(cursor);
    try {
      let resumen: { total: number; pagina: number; conteos: Record<string, number> } | undefined;
      if (porPaginas) {
        const contar = (filtro: Prisma.TicketWhereInput) => this.prisma.ticket.count({ where: filtro });
        const [todos, mios, vencidos, sinAsignar, abiertos] = await Promise.all([
          contar(base),
          contar(con(dondeMios(principal.id))),
          contar(con(dondeVencidos(ahora))),
          contar(con(dondeSinAsignar())),
          contar(con(dondeAbiertos())),
        ]);
        const conteos = { todos, mios, vencidos, 'sin-asignar': sinAsignar, abiertos };
        const total = !vista
          ? todos
          : Object.hasOwn(conteos, vista)
            ? (conteos as Record<string, number>)[vista]!
            : await contar(where);
        const ultima = Math.max(1, Math.ceil(total / take));
        resumen = { total, pagina: Math.min(Math.max(filtros.pagina ?? 1, 1), ultima), conteos };
      }
      const filas = await this.prisma.ticket.findMany({
        where,
        take: resumen ? take : take + 1,
        skip: resumen ? (resumen.pagina - 1) * take : desde ? 1 : 0,
        cursor: desde ? { id: desde } : undefined,
        orderBy: ordenDeBandeja(filtros.orden, filtros.sentido),
        select: {
          id: true,
          numero: true,
          titulo: true,
          estado: true,
          responsableId: true,
          solicitanteId: true,
          nivel: true,
          canalOrigen: true,
          asisEstado: true,
          fechaObjetivoSolucion: true,
          empresaCod: true,
          empresaNombre: true,
          sede: { select: { nombre: true, esExterna: true } },
          categoria: { select: { nombre: true } },
          responsable: { select: { nombre: true } },
          solicitante: { select: { nombre: true } },
          actas: { select: { numero: true }, orderBy: { version: 'desc' }, take: 3 },
        },
      });
      const hayMas = filas.length > take;
      const items = (hayMas ? filas.slice(0, take) : filas).map((item) => ({
        id: item.id,
        numero: item.numero,
        titulo: item.titulo,
        estado: item.estado,
        estadoNombre: ESTADO_TICKET[item.estado],
        nivel: item.nivel,
        canal: item.canalOrigen,
        categoria: item.categoria?.nombre ?? '',
        // Una empresa externa se identifica por su nombre; las del grupo, por la empresa de Esculapio del caso.
        empresa: item.sede?.esExterna
          ? item.sede.nombre
          : item.empresaCod
            ? etiquetaEmpresa({ cod: item.empresaCod, nombre: item.empresaNombre ?? item.empresaCod })
            : (item.sede?.nombre ?? null),
        empresaExterna: Boolean(item.sede?.esExterna),
        asisEstado: item.asisEstado,
        responsableId: item.responsableId,
        solicitanteId: item.solicitanteId,
        responsableNombre: item.responsable?.nombre ?? null,
        solicitanteNombre: item.solicitante?.nombre ?? null,
        fechaObjetivoSolucion: item.fechaObjetivoSolucion,
        actas: item.actas.map((acta) => acta.numero),
      }));
      return { items, nextCursor: hayMas ? (items.at(-1)?.id ?? null) : null, limit: take, ...resumen };
    } catch (error) {
      const texto = error instanceof Error ? error.message : '';
      if (/Can't reach database|ECONNREFUSED|P1001|P2021/.test(texto)) {
        throw new HttpException(
          { code: 'internal_error', message: 'La base de datos no está disponible.' },
          HttpStatus.SERVICE_UNAVAILABLE,
        );
      }
      throw error;
    }
  }

  async crear(
    solicitanteId: string,
    entrada: {
      categoriaId?: string;
      subcategoriaId?: string;
      subcategoriaIds?: string[];
      observacionCategoria?: string;
      titulo?: string;
      /** El solicitante escribió el título en el formulario (no lo armó el sistema). */
      tituloPropio?: boolean;
      /** ASIS atiende primero el caso (solo para solicitantes). */
      asisAtiende?: boolean;
      descripcion: string;
      ubicacionId?: string;
      /** Empresa para la que se abre el ticket (si la persona puede elegir). */
      sedeId?: string;
      empresaServidor?: string;
      empresaCod?: string;
      areaId?: string;
      equipoId?: string;
      equipoNombre?: string;
      equipoSerial?: string;
      puedeTrabajar?: boolean;
      personas?: number;
      areaCompleta?: boolean;
    },
    empresaSesion: EmpresaDeSesion = null,
    disponibles: { servidor: string; cod: string; nombre: string }[] = [],
  ) {
    const puedeTrabajar = entrada.puedeTrabajar ?? true;
    const personas = entrada.personas ?? 1;
    const areaCompleta = entrada.areaCompleta ?? false;
    const codigo = prioridadPorImpacto({ puedeTrabajar, personas, areaCompleta });
    const idsElegidos = [
      ...new Set(
        [...(entrada.subcategoriaIds ?? []), entrada.subcategoriaId].filter((id): id is string => Boolean(id)),
      ),
    ];
    let categoriaId = entrada.categoriaId?.trim() || '';
    if (!categoriaId) {
      const categoriaDefecto = await this.prisma.categoria.findFirst({
        where: {
          deletedAt: null,
          activo: true,
          NOT: { nombre: { equals: 'Cuentas', mode: 'insensitive' } },
        },
        orderBy: { nombre: 'asc' },
        select: { id: true },
      });
      if (!categoriaDefecto) {
        throw new HttpException(
          { code: 'not_found', message: 'No hay categorías activas para registrar el caso.' },
          HttpStatus.NOT_FOUND,
        );
      }
      categoriaId = categoriaDefecto.id;
    }
    const tipos = idsElegidos.length
      ? await this.prisma.subcategoria.findMany({
          where: { id: { in: idsElegidos }, categoriaId, deletedAt: null, activo: true },
          select: { id: true, nombre: true },
        })
      : [];
    const observacion = entrada.observacionCategoria?.trim() ?? '';
    const eligioOtros = tipos.some((item) => item.nombre.toLowerCase() === 'otros') || (!tipos.length && observacion);
    if (eligioOtros && observacion.length < 4) {
      throw new HttpException(
        { code: 'validation_error', message: 'Si eliges Otros, escribe una observación de al menos 4 caracteres.' },
        HttpStatus.BAD_REQUEST,
      );
    }
    const nombresTipo = tipos.map((item) => item.nombre);
    if (observacion && !nombresTipo.some((nombre) => nombre.toLowerCase() === 'otros')) {
      nombresTipo.push(`Otros: ${observacion}`);
    } else if (observacion) {
      const indice = nombresTipo.findIndex((nombre) => nombre.toLowerCase() === 'otros');
      if (indice >= 0) {
        nombresTipo[indice] = `Otros: ${observacion}`;
      }
    }
    const subcategoriaId = tipos.find((item) => item.nombre.toLowerCase() !== 'otros')?.id ?? tipos[0]?.id ?? null;
    const descripcionBase = entrada.descripcion.trim();
    if (descripcionBase.length < 8) {
      throw new HttpException(
        { code: 'validation_error', message: 'Describe qué está pasando con al menos 8 caracteres.' },
        HttpStatus.BAD_REQUEST,
      );
    }
    const descripcion =
      nombresTipo.length > 0 ? `Tipos: ${nombresTipo.join(' · ')}\n\n${descripcionBase}` : descripcionBase;
    const tituloPropio = Boolean(entrada.tituloPropio && entrada.titulo?.trim());
    const titulo = tituloEnMayusculas(
      (
        entrada.titulo?.trim() ||
        (nombresTipo[0] ? nombresTipo[0].slice(0, 120) : descripcionBase.slice(0, 80)) ||
        'Solicitud de mesa de ayuda'
      ).slice(0, 120),
    );
    const asisAtiende = Boolean(entrada.asisAtiende);
    const permitidas = await this.empresasPermitidasParaCrear(solicitanteId, empresaSesion, disponibles);
    if (entrada.empresaCod || entrada.sedeId) {
      const valida = entrada.empresaCod
        ? permitidas.some(
            (fila) => fila.cod === entrada.empresaCod && (fila.servidor ?? '') === (entrada.empresaServidor ?? ''),
          )
        : permitidas.some((fila) => fila.sedeId === entrada.sedeId);
      if (!valida) {
        throw new HttpException(
          { code: 'validation_error', message: 'No puedes abrir un ticket para esa empresa.' },
          HttpStatus.BAD_REQUEST,
        );
      }
    }
    const empresaTicket = empresaDelTicket(
      permitidas,
      { servidor: entrada.empresaServidor, cod: entrada.empresaCod, sedeId: entrada.sedeId },
      empresaSesion,
    );
    // Quien puede abrir para varias empresas y entró con otra tiene que elegir una de las suyas.
    const conCodigo = permitidas.filter((fila) => fila.cod);
    const esPermitida =
      !empresaTicket ||
      conCodigo.length === 0 ||
      permitidas.some(
        (fila) =>
          (fila.cod ?? fila.codigoEsculapio) === empresaTicket.cod &&
          (!fila.servidor || !empresaTicket.servidor || fila.servidor === empresaTicket.servidor),
      );
    if (!esPermitida) {
      throw new HttpException(
        { code: 'validation_error', message: 'Elige la empresa del ticket.' },
        HttpStatus.BAD_REQUEST,
      );
    }
    const sedeDeLaEmpresa = empresaTicket
      ? permitidas.find(
          (fila) => fila.cod === empresaTicket.cod && (fila.servidor ?? '') === (empresaTicket.servidor ?? ''),
        )?.sedeId
      : undefined;
    const solicitante = await this.prisma.usuario.findFirst({
      where: { id: solicitanteId },
      select: { id: true, nombre: true, sedeId: true },
    });
    const sedeElegida = entrada.empresaCod ? undefined : entrada.sedeId;
    const elegida = sedeElegida || (entrada.empresaCod ? sedeDeLaEmpresa : undefined);
    const sedesPermitidas = new Set(
      elegida ? [elegida] : [solicitante?.sedeId, ...permitidas.map((fila) => fila.sedeId)].filter(Boolean),
    );
    if (entrada.ubicacionId) {
      const pedida = await this.prisma.ubicacion.findFirst({
        where: { id: entrada.ubicacionId, deletedAt: null },
        select: { sedeId: true },
      });
      if (!pedida || !sedesPermitidas.has(pedida.sedeId)) {
        throw new HttpException(
          { code: 'validation_error', message: 'Esa ubicación no es de tu empresa.' },
          HttpStatus.BAD_REQUEST,
        );
      }
    }

    const creado = await this.prisma.$transaction(async (tx) => {
      const consecutivo = await tx.consecutivo.update({
        where: { prefijo: 'MA' },
        data: { valor: { increment: 1 } },
      });
      let ubicacion = entrada.ubicacionId
        ? await tx.ubicacion.findFirst({ where: { id: entrada.ubicacionId, deletedAt: null } })
        : null;
      if (!ubicacion) {
        const solicitante = await tx.usuario.findUnique({
          where: { id: solicitanteId },
          select: { sedeId: true },
        });
        // La empresa elegida al crear manda; si no hay, la de la persona.
        const sedeDestino = sedeElegida || sedeDeLaEmpresa || solicitante?.sedeId;
        if (sedeDestino) {
          ubicacion = await tx.ubicacion.findFirst({
            where: { sedeId: sedeDestino, deletedAt: null, activo: true },
            orderBy: { createdAt: 'asc' },
          });
          if (!ubicacion) {
            ubicacion = await tx.ubicacion.create({
              data: { sedeId: sedeDestino, nombre: 'General' },
            });
          }
        }
      }
      if (!ubicacion) {
        ubicacion = await tx.ubicacion.findFirst({
          where: { deletedAt: null, activo: true, sede: { esExterna: false, deletedAt: null } },
          orderBy: { createdAt: 'asc' },
        });
      }
      if (!ubicacion) {
        throw new HttpException({ code: 'not_found', message: 'No se encontró la ubicación.' }, HttpStatus.NOT_FOUND);
      }
      if (entrada.equipoId) {
        const equipo = await tx.equipo.findFirst({
          where: { id: entrada.equipoId, sedeId: ubicacion.sedeId, deletedAt: null },
          select: { id: true },
        });
        if (!equipo) {
          throw new HttpException(
            { code: 'validation_error', message: 'Ese equipo no es de la empresa del ticket.' },
            HttpStatus.BAD_REQUEST,
          );
        }
      }
      if (entrada.areaId) {
        const area = await tx.area.findFirst({
          where: {
            id: entrada.areaId,
            deletedAt: null,
            OR: [
              { sedeId: ubicacion.sedeId },
              { sedeId: null },
              ...(solicitante?.sedeId ? [{ sedeId: solicitante.sedeId }] : []),
            ],
          },
          select: { id: true },
        });
        if (area) {
          await tx.usuario.update({ where: { id: solicitanteId }, data: { areaId: area.id } });
        }
      }
      const prioridad = await tx.prioridad.findUnique({ where: { codigo } });
      if (!prioridad) {
        throw new HttpException(
          { code: 'not_found', message: 'No hay prioridades configuradas.' },
          HttpStatus.NOT_FOUND,
        );
      }
      const ahora = new Date();
      const equipoNombre = entrada.equipoNombre?.trim() || null;
      const equipoSerial = entrada.equipoSerial?.trim() || null;
      let equipoId = entrada.equipoId || null;
      const detectado = equipoId ? null : dondeEquipoDetectado(ubicacion.sedeId, equipoSerial, equipoNombre);
      if (detectado) {
        const hallados = await tx.equipo.findMany({ where: detectado, select: { id: true }, take: 2 });
        if (hallados.length === 1) equipoId = hallados[0].id;
      }
      const ticket = await tx.ticket.create({
        data: {
          numero: `MA-${String(consecutivo.valor).padStart(4, '0')}`,
          tipo: 'CORRECTIVO',
          canalOrigen: 'WEB',
          solicitanteId,
          categoriaId,
          subcategoriaId,
          titulo,
          tituloConfirmado: tituloPropio,
          asisEstado: asisAtiende ? 'ATENDIENDO' : null,
          descripcion,
          sedeId: ubicacion.sedeId,
          empresaServidor: empresaTicket?.servidor ?? null,
          empresaCod: empresaTicket?.cod ?? null,
          empresaNombre: empresaTicket?.nombre ?? null,
          ubicacionId: ubicacion.id,
          equipoId,
          equipoNombre,
          equipoSerial,
          impactoPuedeTrabajar: puedeTrabajar,
          impactoPersonas: personas,
          prioridadId: prioridad.id,
          nivel: 'N1',
          estado: 'NUEVO',
          fechaObjetivoPrimeraRespuesta: sumarTiempoHabil(
            ahora,
            prioridad.primeraRespuestaValor,
            prioridad.primeraRespuestaUnidad as Unidad,
          ),
          fechaObjetivoSolucion: sumarTiempoHabil(ahora, prioridad.solucionValor, prioridad.solucionUnidad as Unidad),
        },
      });
      // Lo que escribió la persona es el primer mensaje de la conversación.
      await tx.mensaje.create({
        data: {
          ticketId: ticket.id,
          autorTipo: 'USUARIO',
          autorId: solicitanteId,
          canal: 'WEB',
          contenido: descripcionBase,
          estadoEntrega: 'ENTREGADO',
        },
      });
      await tx.historial.create({
        data: {
          ticketId: ticket.id,
          usuarioId: solicitanteId,
          tipo: 'creacion',
          datosNuevos: {
            numero: ticket.numero,
            estado: 'NUEVO',
            prioridad: codigo,
            tipos: nombresTipo,
            observacionCategoria: observacion || null,
            creadoPorId: solicitanteId,
            creadoPorNombre: solicitante?.nombre ?? null,
            equipoNombre,
            equipoSerial,
          },
        },
      });
      return {
        id: ticket.id,
        numero: ticket.numero,
        titulo: ticket.titulo,
        estado: ticket.estado,
        estadoNombre: ESTADO_TICKET.NUEVO,
        nivel: ticket.nivel,
        canal: ticket.canalOrigen,
        sedeId: ticket.sedeId,
        empresaServidor: ticket.empresaServidor,
        empresaCod: ticket.empresaCod,
        prioridad: codigo,
      };
    });
    // Sin aviso por cada ticket nuevo: el solicitante ya sabe que lo creó y los administradores ven las cifras de
    // «Asignación»; si pasa mucho tiempo sin técnico, reciben el aviso «sin asignar».

    const payloadBandeja = {
      id: creado.id,
      numero: creado.numero,
      titulo: creado.titulo,
      estado: creado.estado,
      estadoNombre: creado.estadoNombre,
      nivel: creado.nivel,
      canal: creado.canal,
      categoria: '',
      responsableNombre: null,
      fechaObjetivoSolucion: null,
      ticketId: creado.id,
    };
    // La bandeja de los administradores se refresca en vivo (no es un aviso, no suena ni queda en la campana).
    // Solo lo reciben quien lo creó y los administradores que pueden verlo.
    const destinos = new Set([solicitanteId, ...(await this.avisos.idsAdministradores([], creado.sedeId, empresaDe(creado)))]);
    for (const destino of destinos) {
      this.tiempo.emitir(destino, 'ticket:creado', payloadBandeja);
    }
    return creado;
  }

  /** Empresas para las que esta persona puede abrir un ticket (ver `empresasParaCrear`). */
  async empresasPermitidasParaCrear(
    usuarioId: string,
    empresaSesion: EmpresaDeSesion = null,
    disponibles: { servidor: string; cod: string; nombre: string }[] = [],
  ): Promise<EmpresaParaCrear[]> {
    const persona = await this.prisma.usuario.findFirst({
      where: { id: usuarioId },
      select: {
        rol: true,
        externa: true,
        superAdmin: true,
        sedeId: true,
        servidoresAsignados: { select: { servidor: true } },
        empresasAsignadas: { select: { servidor: true, empresaCod: true } },
      },
    });
    if (!persona) return [];
    const sedes = await this.prisma.sede.findMany({
      where: { deletedAt: null, activo: true },
      orderBy: { nombre: 'asc' },
      select: { id: true, nombre: true, codigoEsculapio: true, esExterna: true },
    });
    if (persona.externa) return [];
    const catalogo = await this.prisma.catalogoEmpresaEsculapio.findMany({
      orderBy: [{ servidor: 'asc' }, { cod: 'asc' }],
      select: { servidor: true, cod: true, nombre: true, sede: true, sedeId: true, oficial: true },
    });
    const asignadas = empresasDeAtencion(persona, catalogo);
    const alcance = alcanceDeAdministrador(persona, empresaSesion, catalogo);
    return empresasParaCrear({ ...persona, alcance }, sedes, asignadas, empresaSesion, disponibles, catalogo);
  }

  async cambiarEstado(
    actor: Principal,
    ticketId: string,
    destino: EstadoTicket,
    entrada: { solucionAplicada?: string; motivo?: string; causa?: string },
  ) {
    const ticket = await this.prisma.ticket.findFirst({
      where: { id: ticketId, ...(dondeTickets(actor) as Prisma.TicketWhereInput) },
      include: {
        historial: { select: { datosNuevos: true } },
        actas: { where: { estado: 'PENDIENTE_DE_FIRMA' }, select: { id: true } },
      },
    });
    if (!ticket) {
      throw new HttpException({ code: 'not_found', message: 'No se encontró el ticket.' }, HttpStatus.NOT_FOUND);
    }
    // Cancelar pide motivo y solo lo hace un administrador: tiene su propio camino.
    if (destino === 'CANCELADO') {
      throw new HttpException(
        { code: 'conflict', message: 'Para cancelar usa «Cancelar ticket».' },
        HttpStatus.CONFLICT,
      );
    }
    // Cerrar, reabrir y firmar tienen su propio camino: aquí solo se gestiona un caso en atención.
    if (!estaEnAtencion(ticket.estado) && ticket.estado !== 'FIRMA_RECHAZADA') {
      throw new HttpException(
        { code: 'conflict', message: 'Este ticket ya no se puede gestionar en su estado actual.' },
        HttpStatus.CONFLICT,
      );
    }
    const estuvoEnSitio =
      ticket.estado === 'EN_SITIO' ||
      ticket.historial.some((fila) => JSON.stringify(fila.datosNuevos).includes('EN_SITIO'));
    const causa = entrada.causa?.trim() || '';
    const solucionBase = entrada.solucionAplicada?.trim() || '';
    const solucionAplicada =
      [causa ? `Causa / gestión: ${causa}` : '', solucionBase].filter(Boolean).join('\n\n') || ticket.solucionAplicada;
    const decision = puedeTransicionar(ticket.estado, destino, {
      solucionAplicada: solucionAplicada ?? ticket.solucionAplicada,
      motivo: entrada.motivo,
      estuvoEnSitio,
      actaFirmada: false,
      plazoFirmaVencido: false,
    });
    if (!decision.ok) {
      throw new HttpException({ code: 'conflict', message: decision.mensaje }, HttpStatus.CONFLICT);
    }
    // Actas antiguas creadas antes de tiempo: al validar, el caso pasa directo a esperar la firma.
    const pendientes = ticket.actas ?? [];
    const final: EstadoTicket =
      pendientes.length > 0 && ESTADOS_EN_VALIDACION.has(destino) ? 'PENDIENTE_DE_FIRMA' : destino;
    const actualizado = await this.prisma.ticket.update({
      where: { id: ticket.id },
      data: {
        estado: final,
        solucionAplicada: solucionAplicada || ticket.solucionAplicada,
        motivoDescarte: destino === 'DESCARTADO' ? entrada.motivo?.trim() : ticket.motivoDescarte,
        fechaResolucion: ESTADOS_EN_VALIDACION.has(destino)
          ? new Date()
          : estaEnAtencion(final)
            ? null
            : ticket.fechaResolucion,
        // Cuando el equipo gestiona el caso, ASIS deja de atenderlo.
        asisEstado: ticket.asisEstado && ticket.asisEstado !== 'RESUELTO' ? null : undefined,
      },
    });
    await this.prisma.historial.create({
      data: {
        ticketId: ticket.id,
        usuarioId: actor.id,
        tipo: ESTADOS_EN_VALIDACION.has(destino) ? 'validacion' : 'cambio_estado',
        datosPrevios: { estado: ticket.estado },
        datosNuevos: {
          estado: final,
          causa: causa || null,
          solucionAplicada: solucionBase || solucionAplicada || null,
          nivel: ticket.nivel,
        },
      },
    });
    if (estaCerrado(final)) {
      for (const acta of pendientes) {
        await this.prisma.acta.updateMany({
          where: { id: acta.id, estado: 'PENDIENTE_DE_FIRMA' },
          data: { estado: 'CERRADO_SIN_FIRMA' },
        });
        await invalidarFirmas(this.prisma, acta.id);
      }
    }
    const payload = {
      id: actualizado.id,
      numero: actualizado.numero,
      estado: actualizado.estado,
      estadoNombre: ESTADO_TICKET[final],
      ticketId: ticket.id,
    };
    this.tiempo.emitirTicket(ticket.id, 'ticket:estado', payload);
    if (ESTADOS_EN_VALIDACION.has(final)) {
      await this.avisos
        .avisar({
          evento: 'ticket_resuelto',
          usuarios: [ticket.solicitanteId],
          titulo: `${ticket.numero} pasó a validación`,
          cuerpo: 'Confirma si tu solicitud ya está resuelta. Si no respondes en 24 horas, el caso se cierra.',
          clave: () => `resuelto:${ticket.id}:${Date.now()}`,
        })
        .catch(() => undefined);
      this.tiempo.emitir(ticket.solicitanteId, 'ticket:resuelto', payload);
    }
    return payload;
  }

  async listarAdjuntos(actor: Principal, ticketId: string) {
    try {
      await this.detalle(actor, ticketId);
      const filas = await this.prisma.adjunto.findMany({
        where: { ticketId },
        orderBy: { createdAt: 'asc' },
        select: { id: true, nombre: true, tamano: true, mime: true, subidoPorId: true, createdAt: true },
      });
      return { items: filas };
    } catch (error) {
      if (error instanceof HttpException) {
        throw error;
      }
      return { items: [] };
    }
  }

  async detalle(actor: Principal, ticketId: string) {
    const ticket = await this.prisma.ticket.findFirst({
      where: { id: ticketId, ...(dondeTickets(actor) as Prisma.TicketWhereInput) },
      include: {
        categoria: true,
        subcategoria: true,
        prioridad: true,
        sede: true,
        ubicacion: true,
        equipo: true,
        solicitante: { select: { id: true, nombre: true } },
        responsable: { select: { id: true, nombre: true } },
        mensajes: {
          orderBy: { fecha: 'asc' },
          include: {
            autor: { select: { nombre: true } },
            adjunto: { select: { id: true, nombre: true, mime: true, tamano: true } },
          },
        },
        adjuntos: { orderBy: { createdAt: 'asc' } },
        historial: { orderBy: { fecha: 'asc' } },
        actas: {
          orderBy: { version: 'desc' },
          take: 1,
          select: {
            id: true,
            numero: true,
            version: true,
            estado: true,
            contenido: true,
            firmas: { where: { resultado: 'RECHAZO' }, select: { motivoRechazo: true }, take: 1 },
          },
        },
      },
    });
    if (!ticket) {
      throw new HttpException({ code: 'not_found', message: 'No se encontró el ticket.' }, HttpStatus.NOT_FOUND);
    }
    const ahora = new Date();
    const { actas, ...datos } = ticket;
    const ultima = actas?.[0];
    const trabajo = (ultima?.contenido as { trabajo?: Record<string, string> } | undefined)?.trabajo;
    return {
      ...datos,
      acta: ultima
        ? {
            id: ultima.id,
            numero: ultima.numero,
            version: ultima.version,
            estado: ultima.estado,
            motivoRechazo: ultima.firmas[0]?.motivoRechazo ?? null,
            trabajo: trabajo ?? null,
          }
        : null,
      estadoNombre: ESTADO_TICKET[ticket.estado],
      porVencer: ticket.fechaObjetivoSolucion
        ? estaPorVencer(ticket.fechaObjetivoSolucion, ahora, 30, ticket.estado)
        : false,
      mensajes: ticket.mensajes.map((mensaje) => ({
        id: mensaje.id,
        canal: mensaje.canal,
        autorTipo: mensaje.autorTipo,
        autorId: mensaje.autorId ?? null,
        autor: mensaje.autor?.nombre ?? 'ASIS',
        contenido: mensaje.contenido,
        fecha: mensaje.fecha,
        adjuntoId: mensaje.adjuntoId,
        adjunto: mensaje.adjunto
          ? {
              id: mensaje.adjunto.id,
              nombre: mensaje.adjunto.nombre,
              mime: mensaje.adjunto.mime,
              tamano: mensaje.adjunto.tamano,
            }
          : null,
      })),
      adjuntos: ticket.adjuntos.map((adjunto) => ({
        id: adjunto.id,
        nombre: adjunto.nombre,
        tamano: adjunto.tamano,
        mime: adjunto.mime,
        subidoPorId: adjunto.subidoPorId,
      })),
      equipoNombre: ticket.equipoNombre ?? ticket.equipo?.tipo ?? null,
      equipoSerial: ticket.equipoSerial ?? ticket.equipo?.serial ?? null,
      canal: ticket.canalOrigen,
    };
  }

  /** Equipos del inventario de la sede del ticket. */
  async equiposParaTicket(actor: Principal, ticketId: string, texto?: string) {
    const ticket = await this.prisma.ticket.findFirst({
      where: { id: ticketId, ...(dondeTickets(actor) as Prisma.TicketWhereInput) },
      select: { sedeId: true },
    });
    if (!ticket) {
      throw new HttpException({ code: 'not_found', message: 'No se encontró el ticket.' }, HttpStatus.NOT_FOUND);
    }
    if (!ticket.sedeId) return [];
    return this.prisma.equipo.findMany({
      where: { ...dondeBuscarEquipos(ticket.sedeId, texto), ...deEquipo(sedeDeAlcance(actor)) },
      orderBy: [{ tipo: 'asc' }, { placa: 'asc' }],
      take: 50,
      select: { id: true, tipo: true, placa: true, serial: true, marca: true, modelo: true },
    });
  }

  async enlazarEquipo(actor: Principal, ticketId: string, equipoId: string | null | undefined) {
    const ticket = await this.prisma.ticket.findFirst({
      where: { id: ticketId, ...(dondeTickets(actor) as Prisma.TicketWhereInput) },
      select: { id: true, sedeId: true, estado: true, equipoId: true, equipoNombre: true, equipoSerial: true },
    });
    if (!ticket) {
      throw new HttpException({ code: 'not_found', message: 'No se encontró el ticket.' }, HttpStatus.NOT_FOUND);
    }
    if (estaCerrado(ticket.estado) || ticket.estado === 'PENDIENTE_DE_FIRMA') {
      throw new HttpException(
        { code: 'conflict', message: 'Ya no se puede cambiar el equipo de este caso.' },
        HttpStatus.CONFLICT,
      );
    }
    const limite = sedeDeAlcance(actor);
    const equipo = equipoId
      ? await this.prisma.equipo.findFirst({
          where: {
            id: equipoId,
            sedeId: ticket.sedeId ?? SEDE_INEXISTENTE,
            deletedAt: null,
            ...(typeof limite === 'object' ? deEquipo(limite) : {}),
          },
          select: { id: true, tipo: true, placa: true, serial: true },
        })
      : null;
    if (equipoId && !equipo) {
      throw new HttpException(
        { code: 'validation_error', message: 'Ese equipo no es de la empresa del ticket.' },
        HttpStatus.BAD_REQUEST,
      );
    }
    const datos = {
      equipoId: equipo?.id ?? null,
      equipoNombre: equipo ? nombreDeEquipo(equipo) : null,
      equipoSerial: equipo?.serial ?? null,
    };
    await this.prisma.ticket.update({ where: { id: ticket.id }, data: datos });
    await this.prisma.historial.create({
      data: {
        ticketId: ticket.id,
        usuarioId: actor.id,
        tipo: 'equipo',
        datosPrevios: { equipoId: ticket.equipoId, equipoNombre: ticket.equipoNombre, equipoSerial: ticket.equipoSerial },
        datosNuevos: datos,
      },
    });
    return datos;
  }

  async comentar(actor: Principal, ticketId: string, contenido: string) {
    const ticket = await this.detalle(actor, ticketId);
    this.exigirSinCancelar(ticket.estado);
    const autorTipo =
      actor.rol === 'SOLICITANTE'
        ? 'USUARIO'
        : actor.rol === 'TECNICO'
          ? 'TECNICO'
          : actor.rol === 'ADMINISTRADOR'
            ? 'TECNICO'
            : 'USUARIO';
    const mensaje = await this.prisma.mensaje.create({
      data: {
        ticketId,
        autorTipo,
        autorId: actor.id,
        canal: 'WEB',
        contenido: contenido.trim(),
        estadoEntrega: 'ENTREGADO',
      },
      include: {
        autor: { select: { nombre: true } },
        adjunto: { select: { id: true, nombre: true, mime: true, tamano: true } },
      },
    });
    const payload = {
      id: mensaje.id,
      canal: mensaje.canal,
      autorTipo: mensaje.autorTipo,
      autorId: actor.id,
      autor: mensaje.autor?.nombre ?? 'Usuario',
      contenido: mensaje.contenido,
      fecha: mensaje.fecha,
      ticketId,
      adjuntoId: mensaje.adjuntoId,
      adjunto: mensaje.adjunto,
    };
    this.tiempo.emitirTicket(ticketId, 'ticket:mensaje', payload);
    const destinos = await this.destinosChat(ticketId, actor.id);
    for (const usuarioId of destinos) {
      this.tiempo.emitir(usuarioId, 'ticket:mensaje', payload);
    }
    await this.avisos
      .avisar({
        evento: 'nuevo_mensaje',
        usuarios: destinos,
        titulo: `Mensaje en ${ticket.numero}`,
        cuerpo: contenido.trim().slice(0, 160),
        clave: () => `msg:${ticketId}:${mensaje.id}`,
        ticketId,
        agrupar: { prefijo: `msg:${ticketId}:`, titulo: `Mensajes nuevos en ${ticket.numero}` },
      })
      .catch(() => undefined);
    // Mientras ASIS atiende el caso, contesta a lo que escribe la persona.
    if (ticket.asisEstado === 'ATENDIENDO' && actor.id === ticket.solicitante.id) {
      this.asis.responder(ticketId);
    }
    return payload;
  }

  /** Solicitante y responsable (excepto quien escribe). */
  private async destinosChat(ticketId: string, autorId: string): Promise<string[]> {
    const ticket = await this.prisma.ticket.findFirst({
      where: { id: ticketId, deletedAt: null },
      select: { solicitanteId: true, responsableId: true, sedeId: true },
    });
    if (!ticket) {
      return [];
    }
    const destinos = new Set<string>();
    if (ticket.solicitanteId !== autorId) {
      destinos.add(ticket.solicitanteId);
    }
    if (ticket.responsableId && ticket.responsableId !== autorId) {
      destinos.add(ticket.responsableId);
    }
    // Los administradores ven el hilo en el ticket; no reciben un aviso por cada mensaje.
    return [...destinos];
  }

  private validarPermisoAdjunto(ticket: { solicitante: { id: string } }, actor: Principal) {
    const esSolicitante = ticket.solicitante.id === actor.id;
    const esEquipo = actor.rol === 'TECNICO' || actor.rol === 'ADMINISTRADOR';
    if (esSolicitante || esEquipo) {
      return { esSolicitante, esEquipo };
    }
    throw new HttpException(
      { code: 'forbidden', message: 'No puedes adjuntar evidencias en este caso.' },
      HttpStatus.FORBIDDEN,
    );
  }

  private bytesDesdeBase64(base64Crudo: string) {
    const limpio = base64Crudo.replace(/^data:[^;]+;base64,/i, '').replace(/\s/g, '');
    if (!limpio) {
      throw new HttpException(
        { code: 'validation_error', message: 'El base64 de la evidencia está vacío.' },
        HttpStatus.BAD_REQUEST,
      );
    }
    let buffer: Buffer;
    try {
      buffer = Buffer.from(limpio, 'base64');
    } catch {
      throw new HttpException(
        { code: 'validation_error', message: 'El base64 de la evidencia no es válido.' },
        HttpStatus.BAD_REQUEST,
      );
    }
    if (!buffer.length) {
      throw new HttpException(
        { code: 'validation_error', message: 'No se pudo decodificar el base64 de la evidencia.' },
        HttpStatus.BAD_REQUEST,
      );
    }
    return buffer;
  }

  /** En un caso cancelado ya no se escribe ni se adjunta: nadie lo está mirando. */
  private exigirSinCancelar(estado: string): void {
    if (estado === 'CANCELADO') {
      throw new HttpException({ code: 'conflict', message: 'Este ticket fue cancelado.' }, HttpStatus.CONFLICT);
    }
  }

  private async guardarAdjuntoNeon(
    actor: Principal,
    ticketId: string,
    archivo: { originalname: string; buffer: Buffer; mimetype: string; size: number },
    opciones: { mensajeRespuesta?: string } = {},
  ) {
    const ticket = await this.detalle(actor, ticketId);
    this.exigirSinCancelar(ticket.estado);
    const extension = extname(archivo.originalname).toLowerCase();
    if (!EXTENSIONES.has(extension) || archivo.size <= 0 || archivo.size > MAX_BYTES) {
      throw new HttpException(
        { code: 'validation_error', message: 'El archivo debe ser png, jpg, pdf, txt o webp y pesar hasta 5 MB.' },
        HttpStatus.BAD_REQUEST,
      );
    }
    if (!archivo.buffer?.length) {
      throw new HttpException(
        { code: 'validation_error', message: 'No se recibió el contenido del archivo.' },
        HttpStatus.BAD_REQUEST,
      );
    }

    const respuesta = opciones.mensajeRespuesta?.trim() ?? '';
    const { esEquipo, esSolicitante } = this.validarPermisoAdjunto(ticket, actor);

    const hash = createHash('sha256').update(archivo.buffer).digest('hex');
    // Copia a ArrayBuffer propio para Prisma Bytes (evita SharedArrayBuffer en tsc).
    const copiaContenido = new ArrayBuffer(archivo.buffer.length);
    const contenidoBytes = new Uint8Array(copiaContenido);
    contenidoBytes.set(archivo.buffer);

    const nombreLimpio = archivo.originalname.replace(/[^\w.\- ]/g, '_').slice(0, 120);
    const adjunto = await this.prisma.adjunto.create({
      data: {
        ticketId,
        nombre: nombreLimpio,
        ruta: RUTA_NEON,
        mime: archivo.mimetype || 'application/octet-stream',
        tamano: archivo.size,
        hash,
        contenido: contenidoBytes,
        subidoPorId: actor.id,
      },
      select: { id: true, nombre: true, tamano: true, mime: true, subidoPorId: true },
    });

    // Chat estilo WhatsApp: la evidencia viaja siempre como mensaje (con o sin texto).
    const contenido = respuesta || `Evidencia: ${adjunto.nombre}`;
    const autorTipo = esEquipo ? 'TECNICO' : 'USUARIO';
    const mensaje = await this.prisma.mensaje.create({
      data: {
        ticketId,
        autorTipo,
        autorId: actor.id,
        canal: 'WEB',
        contenido,
        adjuntoId: adjunto.id,
        estadoEntrega: 'ENTREGADO',
      },
      include: { autor: { select: { nombre: true } } },
    });
    const mensajePayload = {
      id: mensaje.id,
      canal: mensaje.canal,
      autorTipo: mensaje.autorTipo,
      autorId: actor.id,
      autor: mensaje.autor?.nombre ?? 'Usuario',
      contenido: mensaje.contenido,
      fecha: mensaje.fecha,
      ticketId,
      adjuntoId: adjunto.id,
      adjunto: {
        id: adjunto.id,
        nombre: adjunto.nombre,
        mime: adjunto.mime ?? 'application/octet-stream',
        tamano: adjunto.tamano,
      },
    };
    this.tiempo.emitirTicket(ticketId, 'ticket:mensaje', mensajePayload);
    const destinos = await this.destinosChat(ticketId, actor.id);
    for (const usuarioId of destinos) {
      this.tiempo.emitir(usuarioId, 'ticket:mensaje', mensajePayload);
    }
    await this.avisos
      .avisar({
        evento: 'nuevo_mensaje',
        usuarios: destinos,
        titulo: `Evidencia en ${ticket.numero}`,
        cuerpo: contenido.slice(0, 160),
        clave: () => `msg:${ticketId}:${mensaje.id}`,
        ticketId,
        agrupar: { prefijo: `msg:${ticketId}:`, titulo: `Mensajes nuevos en ${ticket.numero}` },
      })
      .catch(() => undefined);

    this.tiempo.emitirTicket(ticketId, 'ticket:adjunto', { ...adjunto, ticketId, accion: 'agregado' });
    // Una imagen que manda la persona mientras ASIS atiende también la lee ASIS (si ya inició su lectura).
    if (ticket.asisEstado === 'ATENDIENDO' && ticket.asisIniciadoEn && actor.id === ticket.solicitante.id) {
      this.asis.responder(ticketId);
    }
    return { ...adjunto, mensaje: mensajePayload, enviadoEnChat: esEquipo || esSolicitante };
  }

  async adjuntar(
    actor: Principal,
    ticketId: string,
    archivo: { originalname: string; buffer: Buffer; mimetype: string; size: number },
    opciones: { mensajeRespuesta?: string } = {},
  ) {
    return this.guardarAdjuntoNeon(actor, ticketId, archivo, opciones);
  }

  /** Recibe evidencia en base64 (petición JSON) y la guarda como BYTEA en Neon. */
  async adjuntarBase64(
    actor: Principal,
    ticketId: string,
    entrada: { nombre: string; mime: string; base64: string },
    opciones: { mensajeRespuesta?: string } = {},
  ) {
    const buffer = this.bytesDesdeBase64(entrada.base64);
    return this.guardarAdjuntoNeon(
      actor,
      ticketId,
      {
        originalname: entrada.nombre || 'evidencia.bin',
        buffer,
        mimetype: entrada.mime || 'application/octet-stream',
        size: buffer.length,
      },
      opciones,
    );
  }

  private async leerContenidoAdjunto(ticketId: string, adjuntoId: string) {
    const adjunto = await this.prisma.adjunto.findFirst({
      where: { id: adjuntoId, ticketId },
      select: { id: true, nombre: true, mime: true, tamano: true, ruta: true, contenido: true },
    });
    if (!adjunto) {
      throw new HttpException({ code: 'not_found', message: 'No se encontró el archivo.' }, HttpStatus.NOT_FOUND);
    }
    if (adjunto.contenido && adjunto.contenido.length > 0) {
      const bytes = Buffer.alloc(adjunto.contenido.length);
      bytes.set(adjunto.contenido);
      return { adjunto, bytes };
    }
    const absoluto = resolverArchivoDisco(adjunto.ruta, ticketId);
    if (absoluto) {
      const bytes = await readFile(absoluto);
      return { adjunto, bytes };
    }
    throw new HttpException(
      {
        code: 'not_found',
        message:
          'Esta evidencia no tiene contenido en Neon. Vuelve a subirla; el visor usa base64 consultado desde la base.',
      },
      HttpStatus.NOT_FOUND,
    );
  }

  /** Devuelve la evidencia desde Neon convertida a base64 para el cliente. */
  async descargarBase64(actor: Principal, ticketId: string, adjuntoId: string) {
    await this.detalle(actor, ticketId);
    const { adjunto, bytes } = await this.leerContenidoAdjunto(ticketId, adjuntoId);
    return {
      id: adjunto.id,
      nombre: adjunto.nombre,
      mime: adjunto.mime || 'application/octet-stream',
      tamano: adjunto.tamano,
      base64: bytes.toString('base64'),
    };
  }

  async descargar(actor: Principal, ticketId: string, adjuntoId: string, inline = false) {
    await this.detalle(actor, ticketId);
    const { adjunto, bytes } = await this.leerContenidoAdjunto(ticketId, adjuntoId);
    const modo = inline ? 'inline' : 'attachment';
    return new StreamableFile(bytes, {
      type: adjunto.mime,
      disposition: `${modo}; filename="${adjunto.nombre}"`,
    });
  }

  async quitarAdjunto(actor: Principal, ticketId: string, adjuntoId: string) {
    const ticket = await this.detalle(actor, ticketId);
    const adjunto = await this.prisma.adjunto.findFirst({ where: { id: adjuntoId, ticketId } });
    if (!adjunto) {
      throw new HttpException({ code: 'not_found', message: 'No se encontró el archivo.' }, HttpStatus.NOT_FOUND);
    }
    const esDueno = adjunto.subidoPorId === actor.id || ticket.solicitante.id === actor.id;
    const esEquipo = actor.rol === 'TECNICO' || actor.rol === 'ADMINISTRADOR';
    if (!esDueno && !esEquipo) {
      throw new HttpException(
        { code: 'forbidden', message: 'No puedes eliminar esta evidencia.' },
        HttpStatus.FORBIDDEN,
      );
    }
    const absoluto = resolverArchivoDisco(adjunto.ruta, ticketId);
    if (absoluto) {
      await unlink(absoluto).catch(() => undefined);
    }
    await this.prisma.mensaje.updateMany({ where: { adjuntoId: adjunto.id }, data: { adjuntoId: null } });
    await this.prisma.adjunto.delete({ where: { id: adjunto.id } });
    this.tiempo.emitirTicket(ticketId, 'ticket:adjunto', { id: adjunto.id, ticketId, accion: 'eliminado' });
    return { ok: true, id: adjunto.id };
  }

  async confirmar(
    actor: Principal,
    ticketId: string,
    entrada: { confirmar: boolean; calificacion?: number; comentario?: string },
  ) {
    const ticket = await this.prisma.ticket.findFirst({
      where: { id: ticketId, solicitanteId: actor.id, deletedAt: null },
      include: {
        historial: { select: { datosNuevos: true } },
        actas: { where: { estado: 'PENDIENTE_DE_FIRMA' }, select: { id: true } },
      },
    });
    if (!ticket) {
      throw new HttpException({ code: 'not_found', message: 'No se encontró el ticket.' }, HttpStatus.NOT_FOUND);
    }
    if (ticket.estado === 'PENDIENTE_DE_FIRMA') {
      throw new HttpException(
        { code: 'conflict', message: 'Este caso tiene un acta. Se cierra cuando firmes el acta.' },
        HttpStatus.CONFLICT,
      );
    }
    if (!ESTADOS_EN_VALIDACION.has(ticket.estado as EstadoTicket)) {
      throw new HttpException(
        { code: 'conflict', message: 'Solo se confirma cuando el técnico ya dejó el caso en validación.' },
        HttpStatus.CONFLICT,
      );
    }
    if (entrada.confirmar && (!entrada.calificacion || entrada.calificacion < 1 || entrada.calificacion > 5)) {
      throw new HttpException(
        { code: 'validation_error', message: 'Califica la atención de 1 a 5.' },
        HttpStatus.BAD_REQUEST,
      );
    }
    if (!entrada.confirmar && !entrada.comentario?.trim()) {
      throw new HttpException(
        { code: 'validation_error', message: 'Indica por qué la solicitud aún no está solucionada.' },
        HttpStatus.BAD_REQUEST,
      );
    }
    const estuvoEnSitio =
      ticket.estado === 'EN_SITIO' ||
      ticket.historial.some((fila) => JSON.stringify(fila.datosNuevos).includes('EN_SITIO'));
    // Confirmar cierra el ticket sin exigir acta. Si ya hay un acta pendiente, el caso espera su firma.
    const conActa = ticket.actas.length > 0;
    const destino: EstadoTicket = !entrada.confirmar ? 'REABIERTO' : conActa ? 'PENDIENTE_DE_FIRMA' : 'CERRADO';
    const decision = puedeTransicionar(ticket.estado as EstadoTicket, destino, {
      estuvoEnSitio: estuvoEnSitio || conActa,
      actaFirmada: false,
      plazoFirmaVencido: false,
      solucionAplicada: ticket.solucionAplicada,
      motivo: entrada.comentario,
    });
    if (!decision.ok) {
      throw new HttpException({ code: 'conflict', message: decision.mensaje }, HttpStatus.CONFLICT);
    }
    const movido = await this.prisma.ticket.updateMany({
      where: { id: ticket.id, estado: ticket.estado },
      data: {
        estado: destino,
        calificacion: entrada.confirmar ? entrada.calificacion : null,
        fechaCierre: destino === 'CERRADO' ? new Date() : null,
        ...(entrada.confirmar ? {} : { fechaResolucion: null }),
      },
    });
    if (movido.count === 0) {
      throw new HttpException(
        { code: 'conflict', message: 'El caso cambió mientras confirmabas. Vuelve a abrirlo.' },
        HttpStatus.CONFLICT,
      );
    }
    if (!entrada.confirmar) {
      for (const acta of ticket.actas) {
        await this.prisma.acta.updateMany({
          where: { id: acta.id, estado: 'PENDIENTE_DE_FIRMA' },
          data: { estado: 'FIRMA_RECHAZADA' },
        });
        await this.prisma.firma.create({
          data: {
            actaId: acta.id,
            firmanteId: actor.id,
            rol: 'SOLICITANTE',
            metodo: 'SESION_WEB',
            resultado: 'RECHAZO',
            motivoRechazo: entrada.comentario?.trim(),
          },
        });
        await invalidarFirmas(this.prisma, acta.id);
      }
    }
    await this.prisma.historial.create({
      data: {
        ticketId: ticket.id,
        usuarioId: actor.id,
        tipo: entrada.confirmar ? 'confirmacion' : 'reapertura',
        datosPrevios: { estado: ticket.estado },
        datosNuevos: {
          estado: destino,
          calificacion: entrada.calificacion ?? null,
          comentario: entrada.comentario?.trim() || null,
        },
      },
    });
    if (!entrada.confirmar && entrada.comentario?.trim()) {
      await this.comentar(actor, ticketId, entrada.comentario.trim()).catch(() => undefined);
    }
    const afectados = [ticket.responsableId, ticket.solicitanteId].filter((id): id is string => Boolean(id));
    for (const usuarioId of afectados) {
      this.tiempo.emitir(usuarioId, 'ticket:estado', {
        ticketId: ticket.id,
        estado: destino,
        estadoNombre: ESTADO_TICKET[destino],
      });
    }
    this.tiempo.emitirTicket(ticket.id, 'ticket:estado', {
      ticketId: ticket.id,
      estado: destino,
      estadoNombre: ESTADO_TICKET[destino],
    });
    return { estado: destino, estadoNombre: ESTADO_TICKET[destino] };
  }

  async revisarPlazos() {
    const ahora = new Date();
    await this.asis.vencerEsperas(ahora).catch((error: unknown) =>
      registrar('error', 'No se pudieron revisar los casos que esperan a ASIS.', {
        evento: 'asis_ticket_error',
        causa: error instanceof Error ? error.message : String(error),
      }),
    );
    const horasConfirmacion = await this.configuracion.numero('plazo_confirmacion_horas', 24);
    const abiertos = await this.prisma.ticket.findMany({
      where: {
        deletedAt: null,
        estado: { notIn: ['CERRADO', 'CERRADO_CON_ACTA', 'CERRADO_SIN_FIRMA', 'CANCELADO', 'DESCARTADO'] },
        fechaObjetivoSolucion: { not: null },
      },
      select: {
        id: true,
        numero: true,
        nivel: true,
        estado: true,
        fechaObjetivoSolucion: true,
        fechaResolucion: true,
        responsableId: true,
        sedeId: true,
        empresaServidor: true,
        empresaCod: true,
        historial: { select: { datosNuevos: true } },
        actas: { where: { estado: 'PENDIENTE_DE_FIRMA' }, select: { id: true }, take: 1 },
      },
    });
    let avisos = 0;
    let reabiertos = 0;
    for (const ticket of abiertos) {
      const estuvoEnSitio =
        ticket.estado === 'EN_SITIO' ||
        ticket.historial.some((fila) => JSON.stringify(fila.datosNuevos).includes('EN_SITIO'));
      const cierraPorConfirmacion =
        debeCerrarSinConfirmacion(ticket.estado, ticket.fechaResolucion, ahora, horasConfirmacion) &&
        !estuvoEnSitio &&
        ticket.actas.length === 0;
      if (cierraPorConfirmacion) {
        const cerrado = await this.prisma.ticket.updateMany({
          where: { id: ticket.id, estado: ticket.estado, actas: { none: { estado: 'PENDIENTE_DE_FIRMA' } } },
          data: { estado: 'CERRADO', fechaCierre: ahora },
        });
        if (cerrado.count === 0) continue;
        await this.prisma.historial.create({
          data: {
            ticketId: ticket.id,
            tipo: 'cierre_automatico',
            datosPrevios: { estado: ticket.estado },
            datosNuevos: {
              estado: 'CERRADO',
              motivo: `Sin confirmación del solicitante en ${horasConfirmacion} h`,
            },
          },
        });
        this.tiempo.emitirTicket(ticket.id, 'ticket:estado', {
          ticketId: ticket.id,
          estado: 'CERRADO',
          estadoNombre: ESTADO_TICKET.CERRADO,
        });
        reabiertos += 1;
        continue;
      }
      if (ticket.fechaObjetivoSolucion && estaPorVencer(ticket.fechaObjetivoSolucion, ahora, 30, ticket.estado)) {
        const eventoBase = `por_vencer:${ticket.id}`;
        // Lo recibe quien tiene el caso; si nadie lo tiene, los administradores.
        const destinos = ticket.responsableId
          ? [ticket.responsableId]
          : await this.avisos.idsAdministradores([], ticket.sedeId, empresaDe(ticket));
        for (const usuarioId of destinos) {
          const evento = `${eventoBase}:${usuarioId}`;
          const existe = await this.prisma.notificacion.findFirst({ where: { evento } });
          if (!existe) {
            await this.avisos.avisar({
              evento: 'por_vencer',
              usuarios: [usuarioId],
              titulo: `${ticket.numero} está por vencer`,
              cuerpo: 'El tiempo de solución está por cumplirse.',
              clave: () => evento,
            });
            avisos += 1;
          }
        }
      }
    }
    avisos += await this.avisarSinAsignar(ahora);
    return { avisos, reabiertos };
  }

  /** Avisa a los administradores de los casos que llevan demasiado tiempo sin responsable (una vez por día). */
  private async avisarSinAsignar(ahora: Date): Promise<number> {
    const horas = await this.configuracion.numero('horas_sin_asignar', 4);
    const limite = new Date(ahora.getTime() - horas * 3_600_000);
    const olvidados = await this.prisma.ticket.findMany({
      where: { deletedAt: null, ...dondeSinAsignar(), fechaCreacion: { lte: limite } },
      select: { id: true, numero: true, titulo: true, sedeId: true, empresaServidor: true, empresaCod: true },
      take: 20,
    });
    if (olvidados.length === 0) return 0;
    const dia = ahora.toISOString().slice(0, 10);
    for (const ticket of olvidados) {
      await this.avisos.avisar({
        evento: 'sin_asignar_largo',
        usuarios: await this.avisos.idsAdministradores([], ticket.sedeId, empresaDe(ticket)),
        titulo: `${ticket.numero} sigue sin técnico`,
        cuerpo: `Lleva más de ${horas} horas sin asignar: ${ticket.titulo}.`,
        clave: (destino) => `sin_asignar_largo:${ticket.id}:${dia}:${destino}`,
        ticketId: ticket.id,
      });
    }
    return olvidados.length;
  }

  /** Quien pidió el caso se entera de que ya tiene técnico (o de que cambió). */
  private async avisarSolicitanteAsignacion(
    ticket: { id: string; numero: string; titulo: string; solicitanteId: string; responsableId: string | null },
    responsable: { id: string; nombre: string },
    actorId: string,
  ): Promise<void> {
    if (ticket.solicitanteId === actorId || ticket.solicitanteId === responsable.id) {
      return;
    }
    const cambio = Boolean(ticket.responsableId && ticket.responsableId !== responsable.id);
    await this.avisos
      .avisar({
        evento: 'solicitud_asignada',
        usuarios: [ticket.solicitanteId],
        titulo: cambio
          ? `Cambió el técnico de tu solicitud ${ticket.numero}`
          : `Tu solicitud ${ticket.numero} ya tiene técnico`,
        cuerpo: `${responsable.nombre} la atenderá. ${ticket.titulo}`,
        clave: (usuarioId) => `solicitud_asignada:${ticket.id}:${responsable.id}:${usuarioId}:${Date.now()}`,
        ticketId: ticket.id,
        enlace: `/tickets/${ticket.id}`,
      })
      .catch(() => undefined);
  }

  async escalar(
    actor: Principal,
    ticketId: string,
    entrada: {
      nivelDestino: Nivel;
      responsableId: string;
      observacion?: string;
      motivo?: string;
      acciones?: string;
      empresa?: { servidor: string; cod: string };
    },
  ) {
    const ticket = await this.prisma.ticket.findFirst({
      where: { id: ticketId, ...(dondeTickets(actor) as Prisma.TicketWhereInput) },
      include: { prioridad: true, solicitante: true, sede: { select: { codigoEsculapio: true } } },
    });
    if (!ticket) {
      throw new HttpException({ code: 'not_found', message: 'No se encontró el ticket.' }, HttpStatus.NOT_FOUND);
    }
    if (!estaEnAtencion(ticket.estado)) {
      throw new HttpException(
        { code: 'conflict', message: 'Solo se puede escalar un ticket que está en atención.' },
        HttpStatus.CONFLICT,
      );
    }
    if (!['N1', 'N2', 'N3'].includes(entrada.nivelDestino) || !uuidValido(entrada.responsableId)) {
      throw new HttpException(
        { code: 'validation_error', message: 'Elige el nivel y el técnico para escalar.' },
        HttpStatus.BAD_REQUEST,
      );
    }
    const observacion = entrada.observacion?.trim() || entrada.motivo?.trim() || entrada.acciones?.trim() || '';
    const decision = validarEscalamiento({
      nivelActual: ticket.nivel,
      nivelDestino: entrada.nivelDestino,
      observacion,
      responsableId: entrada.responsableId,
      areaCompleta: ticket.prioridad?.codigo === 'CRITICA',
    });
    if (!decision.ok) {
      throw new HttpException({ code: 'conflict', message: decision.mensaje }, HttpStatus.CONFLICT);
    }
    const responsable = await this.prisma.usuario.findFirst({
      where: {
        id: entrada.responsableId,
        activo: true,
        deletedAt: null,
        rol: 'TECNICO',
        niveles: { some: { nivel: entrada.nivelDestino } },
      },
      include: {
        servidoresAsignados: { select: { servidor: true } },
        empresasAsignadas: { select: { servidor: true, empresaCod: true } },
      },
    });
    if (!responsable) {
      throw new HttpException(
        { code: 'validation_error', message: 'Asigna un técnico de ese nivel.' },
        HttpStatus.BAD_REQUEST,
      );
    }
    exigirTecnicoDeAlcance(actor, ticket, responsable);
    await this.exigirTecnicoDeSusSedes(actor, responsable.id);
    const catalogo = await this.catalogoSiHaceFalta([responsable]);
    const eleccion = elegirEmpresa(
      empresasDeAtencion(responsable, catalogo),
      entrada.empresa,
      ticket.empresaCod ?? ticket.sede?.codigoEsculapio,
      ticket.empresaServidor,
    );
    if (!eleccion.ok) {
      throw new HttpException({ code: 'validation_error', message: eleccion.mensaje }, HttpStatus.BAD_REQUEST);
    }
    const empresa = eleccion.empresa;
    await this.prisma.escalamiento.create({
      data: {
        ticketId,
        nivelOrigen: ticket.nivel,
        nivelDestino: entrada.nivelDestino,
        motivo: observacion,
        acciones: observacion,
        usuarioId: actor.id,
      },
    });
    const estado = 'ASIGNADO';
    const veniaDeAsis = Boolean(ticket.asisEstado && ticket.asisEstado !== 'RESUELTO');
    await this.prisma.ticket.update({
      where: { id: ticketId },
      data: {
        nivel: entrada.nivelDestino,
        estado,
        responsableId: responsable.id,
        asisEstado: veniaDeAsis ? null : undefined,
        empresaAtencionServidor: empresa?.servidor ?? null,
        empresaAtencionCod: empresa?.cod ?? null,
        empresaAtencionNombre: empresa?.nombre ?? null,
      },
    });
    if (veniaDeAsis) {
      await this.asis.traspasar(ticketId, responsable.nombre).catch(() => undefined);
    }
    await this.prisma.historial.create({
      data: {
        ticketId,
        usuarioId: actor.id,
        tipo: 'escalamiento',
        datosPrevios: { nivel: ticket.nivel, estado: ticket.estado, responsableId: ticket.responsableId },
        datosNuevos: {
          nivel: entrada.nivelDestino,
          estado,
          responsableId: responsable.id,
          responsableNombre: responsable.nombre,
          asignadoPorId: actor.id,
          empresa: empresa ? etiquetaEmpresa(empresa) : null,
          observacion,
        },
      },
    });
    // Solo el técnico que recibe el caso recibe aviso.
    if (responsable.id !== actor.id) {
      await this.avisos
        .avisar({
          evento: 'ticket_asignado',
          usuarios: [responsable.id],
          titulo: empresa
            ? `Tienes el ticket ${ticket.numero} para ${etiquetaEmpresa(empresa)}`
            : `${ticket.numero} escaló a ${entrada.nivelDestino} y es tuyo`,
          cuerpo: ticket.titulo,
          clave: () => `nivel:${ticketId}:${entrada.nivelDestino}:${Date.now()}`,
          ticketId,
          enlace: `/tickets/${ticketId}`,
        })
        .catch(() => undefined);
    }
    await this.avisarSolicitanteAsignacion(ticket, responsable, actor.id);
    this.tiempo.emitir(responsable.id, 'ticket:asignado', {
      ticketId,
      numero: ticket.numero,
      nivel: entrada.nivelDestino,
      responsableId: responsable.id,
    });
    this.tiempo.emitirTicket(ticketId, 'ticket:estado', {
      ticketId,
      estado,
      estadoNombre: ESTADO_TICKET[estado],
      nivel: entrada.nivelDestino,
      responsableId: responsable.id,
      responsableNombre: responsable.nombre,
      asisEstado: veniaDeAsis ? null : ticket.asisEstado,
    });
    return { nivel: entrada.nivelDestino, estado, devolucion: false, responsableId: responsable.id };
  }

  async ruta(actor: Principal, ticketId: string) {
    const ticket = await this.prisma.ticket.findFirst({
      where: { id: ticketId, ...(dondeTickets(actor) as Prisma.TicketWhereInput) },
      include: {
        escalamientos: { orderBy: { fecha: 'asc' }, include: { usuario: { select: { nombre: true } } } },
        responsable: { select: { nombre: true } },
      },
    });
    if (!ticket) {
      throw new HttpException({ code: 'not_found', message: 'No se encontró el ticket.' }, HttpStatus.NOT_FOUND);
    }
    return {
      nivelActual: ticket.nivel,
      responsable: ticket.responsable?.nombre ?? null,
      primeraRespuesta: ticket.fechaObjetivoPrimeraRespuesta,
      solucion: ticket.fechaObjetivoSolucion,
      tramos: ticket.escalamientos.map((tramo) => ({
        desde: tramo.nivelOrigen,
        hacia: tramo.nivelDestino,
        motivo: tramo.motivo,
        acciones: tramo.acciones,
        quien: tramo.usuario.nombre,
        fecha: tramo.fecha,
      })),
    };
  }

  async carga(actor: Principal, sedeElegida?: string) {
    // El super administrador ve todo; el administrador del grupo, lo de sus sedes; el externo, lo de su empresa.
    const alcance = actor.externa ? null : actor.alcance;
    const sede =
      actor.rol === 'ADMINISTRADOR' && !actor.externa
        ? undefined
        : actor.externa
          ? actor.sedeId || SEDE_INEXISTENTE
          : actor.sedeId;
    const sedePendientes = sede ?? uuidValido(sedeElegida);
    const pendientes = await this.prisma.ticket.findMany({
      where: {
        deletedAt: null,
        ...dondeSinAsignar(),
        ...(alcance ? deTicket({ empresas: alcance }) : {}),
        ...(sedePendientes ? { sedeId: sedePendientes } : {}),
      },
      orderBy: { fechaCreacion: 'asc' },
      select: {
        id: true,
        numero: true,
        titulo: true,
        nivel: true,
        estado: true,
        asisEstado: true,
        sedeId: true,
        empresaCod: true,
        empresaNombre: true,
        sede: { select: { nombre: true, codigoEsculapio: true } },
      },
      take: 500,
    });
    // Primero los casos donde la persona ya espera a un técnico.
    const espera = (asisEstado: string | null) =>
      asisEstado === 'TECNICO_SOLICITADO' || asisEstado === 'DERIVADO' ? 0 : 1;
    pendientes.sort((a, b) => espera(a.asisEstado) - espera(b.asisEstado));
    const tecnicos = await this.prisma.usuario.findMany({
      where: {
        activo: true,
        deletedAt: null,
        rol: 'TECNICO',
        ...(sede ? { sedeId: sede } : {}),
        ...(alcance ? dePersona(alcance) : {}),
      },
      select: {
        id: true,
        nombre: true,
        rol: true,
        externa: true,
        sedeId: true,
        sede: { select: { nombre: true } },
        servidoresAsignados: { select: { servidor: true } },
        empresasAsignadas: { select: { servidor: true, empresaCod: true } },
        niveles: true,
        ticketsAsignados: {
          where: { deletedAt: null, estado: { notIn: [...ESTADOS_CERRADOS] } },
          select: { id: true, nivel: true },
        },
      },
    });
    const catalogo = await this.catalogoSiHaceFalta(tecnicos);
    return {
      pendientes: pendientes.map((ticket) => ({
        id: ticket.id,
        numero: ticket.numero,
        titulo: ticket.titulo,
        nivel: ticket.nivel,
        estado: ticket.estado,
        asisEstado: ticket.asisEstado,
        sede: ticket.sede?.nombre ?? '',
        sedeId: ticket.sedeId ?? null,
        sedeCodigo: ticket.empresaCod ?? ticket.sede?.codigoEsculapio ?? null,
        empresaCod: ticket.empresaCod ?? null,
        empresaNombre: ticket.empresaNombre ?? null,
      })),
      tecnicos: tecnicos.map((tecnico) => ({
        id: tecnico.id,
        nombre: tecnico.nombre,
        sede: tecnico.sede?.nombre ?? '',
        // En pantalla va si es del grupo o externo y su rol, no la sede.
        externa: Boolean(tecnico.externa),
        sedeId: tecnico.sedeId ?? null,
        rol: tecnico.rol ?? 'TECNICO',
        niveles: tecnico.niveles.map((nivel) => nivel.nivel),
        abiertos: tecnico.ticketsAsignados.length,
        // Empresas entre las que se elige al asignarle un ticket (vacío = no hay nada que elegir).
        empresas: empresasDeAtencion(tecnico, catalogo),
      })),
    };
  }

  private async catalogoSiHaceFalta(
    personas: { servidoresAsignados?: unknown[]; empresasAsignadas?: unknown[] }[],
  ): Promise<{ servidor: string; cod: string; nombre: string }[]> {
    const hace = personas.some(
      (persona) => (persona.servidoresAsignados?.length ?? 0) > 0 || (persona.empresasAsignadas?.length ?? 0) > 0,
    );
    if (!hace) return [];
    return this.prisma.catalogoEmpresaEsculapio.findMany({
      orderBy: [{ servidor: 'asc' }, { nombre: 'asc' }],
      select: { servidor: true, cod: true, nombre: true },
    });
  }

  /** Un administrador que maneja solo algunas sedes asigna entre los técnicos que las atienden. */
  private async exigirTecnicoDeSusSedes(actor: Principal, responsableId: string): Promise<void> {
    if (!actor.alcance || actor.externa) return;
    const suyo = await this.prisma.usuario.count({ where: { id: responsableId, ...dePersona(actor.alcance) } });
    if (!suyo) {
      throw new HttpException(
        { code: 'validation_error', message: 'Solo puedes asignar a técnicos de tus empresas.' },
        HttpStatus.BAD_REQUEST,
      );
    }
  }

  /**
   * Cancela tickets en curso: conservan su número, quién lo hizo y el motivo, y dejan de verse en las listas.
   * Los que ya se cerraron o esperan confirmación o firma no se tocan.
   */
  async cancelar(actor: Principal, ids: string[], motivoRaw: string) {
    if (actor.rol !== 'ADMINISTRADOR') {
      throw new HttpException(
        { code: 'forbidden', message: 'Solo un administrador puede cancelar tickets.' },
        HttpStatus.FORBIDDEN,
      );
    }
    const motivo = motivoRaw.trim();
    if (motivo.length < 4) {
      throw new HttpException({ code: 'validation_error', message: 'Escribe el motivo.' }, HttpStatus.BAD_REQUEST);
    }
    const tickets = await this.prisma.ticket.findMany({
      where: { id: { in: [...new Set(ids)] }, ...(dondeTickets(actor) as Prisma.TicketWhereInput) },
      select: {
        id: true,
        numero: true,
        titulo: true,
        estado: true,
        responsableId: true,
        solicitanteId: true,
        asisEstado: true,
      },
    });
    const quien = await this.prisma.usuario.findFirst({ where: { id: actor.id }, select: { nombre: true } });
    const cancelados: string[] = [];
    for (const ticket of tickets.filter((fila) => estaEnAtencion(fila.estado))) {
      // Si alguien lo movió mientras tanto, no se cancela.
      const cambio = await this.prisma.ticket.updateMany({
        where: { id: ticket.id, estado: ticket.estado },
        data: {
          estado: 'CANCELADO',
          motivoCancelacion: motivo,
          fechaCierre: new Date(),
          asisEstado: ticket.asisEstado && ticket.asisEstado !== 'RESUELTO' ? null : undefined,
        },
      });
      if (cambio.count === 0) continue;
      cancelados.push(ticket.numero);
      await this.prisma.historial.create({
        data: {
          ticketId: ticket.id,
          usuarioId: actor.id,
          tipo: 'cancelacion',
          datosPrevios: { estado: ticket.estado, titulo: ticket.titulo },
          datosNuevos: {
            estado: 'CANCELADO',
            motivo,
            canceladoPorId: actor.id,
            canceladoPorNombre: quien?.nombre ?? null,
          },
        },
      });
      const payload = {
        ticketId: ticket.id,
        numero: ticket.numero,
        estado: 'CANCELADO',
        estadoNombre: ESTADO_TICKET.CANCELADO,
      };
      this.tiempo.emitirTicket(ticket.id, 'ticket:estado', payload);
      const destinos = [ticket.solicitanteId, ticket.responsableId].filter(
        (id): id is string => Boolean(id) && id !== actor.id,
      );
      await this.avisos
        .avisar({
          evento: 'ticket_cancelado',
          usuarios: [...new Set(destinos)],
          titulo: `${ticket.numero} fue cancelado`,
          cuerpo: `Motivo: ${motivo.slice(0, 200)}`,
          clave: (usuarioId) => `cancelado:${ticket.id}:${usuarioId}`,
          ticketId: ticket.id,
          enlace: `/tickets/${ticket.id}`,
        })
        .catch(() => undefined);
    }
    if (cancelados.length === 0) {
      throw new HttpException(
        { code: 'conflict', message: 'Solo se cancelan tickets en curso.' },
        HttpStatus.CONFLICT,
      );
    }
    registrar('info', 'Tickets cancelados.', {
      evento: 'tickets_cancelados',
      actor: actor.id,
      cantidad: cancelados.length,
      numeros: cancelados.slice(0, 50),
    });
    return { cancelados: cancelados.length, omitidos: new Set(ids).size - cancelados.length };
  }

  /** Tickets propios abiertos cuyo título no lo escribió la persona (se le pide en un aviso). */
  async sinTitulo(actor: Principal) {
    const filas = await this.prisma.ticket.findMany({
      where: {
        solicitanteId: actor.id,
        deletedAt: null,
        tituloConfirmado: false,
        estado: { notIn: ['CERRADO', 'CERRADO_CON_ACTA', 'CERRADO_SIN_FIRMA', 'CANCELADO', 'DESCARTADO'] },
      },
      orderBy: { fechaCreacion: 'asc' },
      take: 20,
      select: { id: true, numero: true, descripcion: true },
    });
    return {
      items: filas.map((fila) => ({
        id: fila.id,
        numero: fila.numero,
        descripcion: descripcionDePersona(fila.descripcion).slice(0, 160),
      })),
    };
  }

  async ponerTitulo(actor: Principal, ticketId: string, titulo: string) {
    const ticket = await this.prisma.ticket.findFirst({
      where: { id: ticketId, solicitanteId: actor.id, deletedAt: null },
      select: { id: true, numero: true, titulo: true },
    });
    if (!ticket) {
      throw new HttpException({ code: 'not_found', message: 'No se encontró el ticket.' }, HttpStatus.NOT_FOUND);
    }
    const nuevo = tituloEnMayusculas(titulo).slice(0, 80);
    if (nuevo.length < 4) {
      throw new HttpException(
        { code: 'validation_error', message: 'Escribe un título un poco más largo.' },
        HttpStatus.BAD_REQUEST,
      );
    }
    await this.prisma.ticket.update({ where: { id: ticketId }, data: { titulo: nuevo, tituloConfirmado: true } });
    await this.prisma.historial.create({
      data: {
        ticketId,
        usuarioId: actor.id,
        tipo: 'titulo',
        datosPrevios: { titulo: ticket.titulo },
        datosNuevos: { titulo: nuevo, numero: ticket.numero },
      },
    });
    return { id: ticketId, titulo: nuevo };
  }

  async asignar(
    actor: Principal,
    ticketId: string,
    responsableId: string,
    empresaElegida?: { servidor: string; cod: string },
  ) {
    const ticket = await this.prisma.ticket.findFirst({
      where: { id: ticketId, ...(dondeTickets(actor) as Prisma.TicketWhereInput) },
      include: { sede: { select: { codigoEsculapio: true } } },
    });
    if (!ticket) {
      throw new HttpException({ code: 'not_found', message: 'No se encontró el ticket.' }, HttpStatus.NOT_FOUND);
    }
    if (estaCerrado(ticket.estado)) {
      throw new HttpException(
        { code: 'conflict', message: 'Un ticket cerrado no se puede asignar.' },
        HttpStatus.CONFLICT,
      );
    }
    const responsable = await this.prisma.usuario.findFirst({
      where: {
        id: responsableId,
        activo: true,
        deletedAt: null,
        rol: 'TECNICO',
      },
      select: {
        id: true,
        nombre: true,
        rol: true,
        externa: true,
        sedeId: true,
        niveles: { select: { nivel: true } },
        servidoresAsignados: { select: { servidor: true } },
        empresasAsignadas: { select: { servidor: true, empresaCod: true } },
      },
    });
    if (!responsable) {
      throw new HttpException(
        { code: 'validation_error', message: 'El responsable debe ser un técnico activo.' },
        HttpStatus.BAD_REQUEST,
      );
    }
    exigirTecnicoDeAlcance(actor, ticket, responsable);
    await this.exigirTecnicoDeSusSedes(actor, responsable.id);
    const regla = validarAsignacionPorNivel({
      nivelTicket: ticket.nivel as Nivel,
      rolResponsable: 'TECNICO',
      nivelesResponsable: responsable.niveles.map((fila) => fila.nivel as Nivel),
    });
    if (!regla.ok) {
      throw new HttpException({ code: 'validation_error', message: regla.mensaje }, HttpStatus.BAD_REQUEST);
    }
    const catalogo = await this.catalogoSiHaceFalta([responsable]);
    const eleccion = elegirEmpresa(
      empresasDeAtencion(responsable, catalogo),
      empresaElegida,
      ticket.empresaCod ?? ticket.sede?.codigoEsculapio,
      ticket.empresaServidor,
    );
    if (!eleccion.ok) {
      throw new HttpException({ code: 'validation_error', message: eleccion.mensaje }, HttpStatus.BAD_REQUEST);
    }
    const empresa = eleccion.empresa;
    const estado =
      ticket.estado === 'NUEVO' || ticket.estado === 'ESCALADO' || ticket.estado === 'REABIERTO'
        ? 'ASIGNADO'
        : ticket.estado;
    const veniaDeAsis = Boolean(ticket.asisEstado && ticket.asisEstado !== 'RESUELTO');
    await this.prisma.ticket.update({
      where: { id: ticketId },
      data: {
        responsableId,
        estado,
        asisEstado: veniaDeAsis ? null : undefined,
        empresaAtencionServidor: empresa?.servidor ?? null,
        empresaAtencionCod: empresa?.cod ?? null,
        empresaAtencionNombre: empresa?.nombre ?? null,
      },
    });
    const actorNombre = await this.prisma.usuario.findFirst({
      where: { id: actor.id },
      select: { nombre: true },
    });
    await this.prisma.historial.create({
      data: {
        ticketId,
        usuarioId: actor.id,
        tipo: 'asignacion',
        datosPrevios: { responsableId: ticket.responsableId, estado: ticket.estado },
        datosNuevos: {
          responsableId,
          responsableNombre: responsable.nombre,
          asignadoPorId: actor.id,
          asignadoPorNombre: actorNombre?.nombre ?? null,
          estado,
          nivel: ticket.nivel,
          empresa: empresa ? etiquetaEmpresa(empresa) : null,
          fecha: new Date().toISOString(),
        },
      },
    });
    // Quien recibe el caso se entera (salvo que se lo asigne él mismo).
    await this.avisos
      .avisar({
        evento: 'ticket_asignado',
        usuarios: responsable.id === actor.id ? [] : [responsable.id],
        titulo: empresa
          ? `Tienes el ticket ${ticket.numero} para ${etiquetaEmpresa(empresa)}`
          : `${ticket.numero} te fue asignado`,
        cuerpo: ticket.titulo,
        clave: (usuarioId) => `asignado:${ticketId}:${responsable.id}:${usuarioId}:${Date.now()}`,
        ticketId,
        enlace: `/tickets/${ticketId}`,
      })
      .catch(() => undefined);
    await this.avisarSolicitanteAsignacion(ticket, responsable, actor.id);
    if (veniaDeAsis) {
      await this.asis.traspasar(ticketId, responsable.nombre).catch(() => undefined);
    }
    const payloadAsignado = {
      ticketId,
      numero: ticket.numero,
      responsableId,
      responsableNombre: responsable.nombre,
    };
    this.tiempo.emitir(responsable.id, 'ticket:asignado', { ...payloadAsignado, rolDestino: 'tecnico' });
    this.tiempo.emitir(ticket.solicitanteId, 'ticket:asignado', { ...payloadAsignado, rolDestino: 'solicitante' });
    this.tiempo.emitirTicket(ticketId, 'ticket:estado', {
      ticketId,
      estado,
      estadoNombre: ESTADO_TICKET[estado],
      responsableId,
      responsableNombre: responsable.nombre,
      asisEstado: veniaDeAsis ? null : ticket.asisEstado,
    });
    return { id: ticketId, responsableId, estado, empresa: empresa ? etiquetaEmpresa(empresa) : null };
  }

  async reabrirDescarte(actor: Principal, ticketId: string) {
    const ticket = await this.prisma.ticket.findFirst({
      where: { id: ticketId, estado: 'DESCARTADO', ...(dondeTickets(actor) as Prisma.TicketWhereInput) },
    });
    if (!ticket) {
      throw new HttpException(
        { code: 'not_found', message: 'No hay un descarte con ese número.' },
        HttpStatus.NOT_FOUND,
      );
    }
    await this.prisma.ticket.update({ where: { id: ticketId }, data: { estado: 'REABIERTO', fechaResolucion: null, fechaCierre: null } });
    await this.prisma.historial.create({
      data: {
        ticketId,
        usuarioId: actor.id,
        tipo: 'reapertura_descarte',
        datosPrevios: { estado: 'DESCARTADO' },
        datosNuevos: { estado: 'REABIERTO' },
      },
    });
    return { numero: ticket.numero, estado: 'REABIERTO' };
  }
}

/**
 * Los técnicos de una empresa externa solo atienden los casos de su empresa, y el administrador de una empresa
 * externa solo asigna entre los técnicos de la suya.
 */
export function exigirTecnicoDeAlcance(
  actor: { externa?: boolean; sedeId: string | null },
  ticket: { sedeId: string | null },
  responsable: { externa: boolean; sedeId: string | null },
): void {
  if (responsable.externa && responsable.sedeId !== ticket.sedeId) {
    throw new HttpException(
      { code: 'validation_error', message: 'Ese técnico solo atiende los casos de su empresa.' },
      HttpStatus.BAD_REQUEST,
    );
  }
  if (actor.externa && (!responsable.externa || responsable.sedeId !== actor.sedeId)) {
    throw new HttpException(
      { code: 'validation_error', message: 'Solo puedes asignar a técnicos de tu empresa.' },
      HttpStatus.BAD_REQUEST,
    );
  }
}
