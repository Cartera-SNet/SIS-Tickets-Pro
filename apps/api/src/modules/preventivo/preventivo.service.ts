import { empresaDe, sedeDeAlcance, type Ambito } from '../auth/alcance-empresa';
import { deArea, deEquipo, deOrden, dePersona } from '../auth/ambito';
import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import type { Principal } from '../auth/reglas-acceso';
import { ActasService } from '../actas/actas.module';
import { AvisosService } from '../notificaciones/avisos.service';
import { nombreDeSede } from '../inventario/coincidencias';
import {
  dentroDeAnticipacion,
  faltanObligatorios,
  cumplimiento,
  sumarFrecuencia,
  type Frecuencia,
  type ItemChecklist,
  type ResultadoItem,
} from './preventivo-reglas';

type PlanGuardado = { items: ItemChecklist[]; areaIds: string[]; equipoIds: string[] };

function leerPlan(valor: unknown): PlanGuardado {
  if (Array.isArray(valor)) {
    return { items: valor as ItemChecklist[], areaIds: [], equipoIds: [] };
  }
  const cuerpo = valor as PlanGuardado;
  return {
    items: Array.isArray(cuerpo?.items) ? cuerpo.items : [],
    areaIds: Array.isArray(cuerpo?.areaIds) ? cuerpo.areaIds : [],
    equipoIds: Array.isArray(cuerpo?.equipoIds) ? cuerpo.equipoIds : [],
  };
}

/** Técnicos que atienden la sede del equipo: los de esa sede o, si no tienen sedes asignadas, los de su empresa. */
function dondeAtiendenEquipo(equipo: {
  sedeId: string;
  empresaServidor: string | null;
  empresaCod: string | null;
}): Prisma.UsuarioWhereInput {
  const empresa = empresaDe(equipo);
  if (!empresa) return { sedeId: equipo.sedeId };
  return {
    OR: [
      dePersona([empresa]),
      { sedeId: equipo.sedeId, empresasAsignadas: { none: {} }, servidoresAsignados: { none: {} } },
    ],
  };
}

@Injectable()
export class PreventivoService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly actas: ActasService,
    private readonly avisos: AvisosService,
  ) {}

  equipos(ambito?: Ambito) {
    return this.prisma.equipo.findMany({
      where: { deletedAt: null, ...deEquipo(ambito) },
      orderBy: { placa: 'asc' },
      take: 100,
      select: {
        id: true,
        placa: true,
        serial: true,
        tipo: true,
        marca: true,
        modelo: true,
        estado: true,
        empresaId: true,
        esquemaId: true,
        atributos: true,
        empresaCod: true,
        sede: { select: { id: true, nombre: true } },
        area: { select: { id: true, nombre: true } },
        ubicacion: { select: { nombre: true } },
        responsable: { select: { id: true, nombre: true } },
        empresa: { select: { id: true, nombre: true, codigo: true } },
        esquema: { select: { id: true, nombre: true } },
      },
    });
  }

  async tiposInventario(ambito?: Ambito) {
    const deLaSede = deEquipo(ambito);
    const filas = await this.prisma.equipo.findMany({
      where: { deletedAt: null, ...deLaSede },
      select: { tipo: true },
      distinct: ['tipo'],
      orderBy: { tipo: 'asc' },
    });
    const tipos = filas.map((fila) => fila.tipo).filter(Boolean);
    const conteos = await Promise.all(
      tipos.map(async (tipo) => ({
        tipo,
        equipos: await this.prisma.equipo.count({
          where: { deletedAt: null, ...deLaSede, tipo: { equals: tipo, mode: 'insensitive' } },
        }),
      })),
    );
    return conteos;
  }

  async parametros() {
    const anticipacion = await this.prisma.configuracion.findUnique({
      where: { clave: 'anticipacion_ordenes_dias' },
    });
    return {
      anticipacionOrdenesDias: Number(anticipacion?.valor ?? 15),
    };
  }

  async guardarParametros(entrada: { anticipacionOrdenesDias: number }) {
    const dias = Math.max(1, Math.min(90, Math.round(entrada.anticipacionOrdenesDias)));
    await this.prisma.configuracion.upsert({
      where: { clave: 'anticipacion_ordenes_dias' },
      update: {
        valor: String(dias),
        tipo: 'NUMBER',
        descripcion: 'Días de anticipación para generar la orden preventiva.',
      },
      create: {
        clave: 'anticipacion_ordenes_dias',
        valor: String(dias),
        tipo: 'NUMBER',
        descripcion: 'Días de anticipación para generar la orden preventiva.',
      },
    });
    await this.prisma.planPreventivo.updateMany({
      where: { deletedAt: null },
      data: { anticipacionDias: dias },
    });
    return this.parametros();
  }

  async crearEquipo(entrada: {
    placa?: string;
    serial?: string;
    tipo: string;
    marca?: string;
    modelo?: string;
    sedeId: string;
    areaId?: string;
    ubicacionId?: string;
    responsableId?: string;
    estado?: string;
  }) {
    if (!entrada.placa?.trim() && !entrada.serial?.trim()) {
      throw new HttpException(
        { code: 'validation_error', message: 'El equipo necesita placa o serial.' },
        HttpStatus.BAD_REQUEST,
      );
    }
    return this.prisma.equipo.create({
      data: {
        placa: entrada.placa?.trim() || null,
        serial: entrada.serial?.trim() || null,
        tipo: entrada.tipo.trim(),
        marca: entrada.marca?.trim() || null,
        modelo: entrada.modelo?.trim() || null,
        sedeId: entrada.sedeId,
        areaId: entrada.areaId || null,
        ubicacionId: entrada.ubicacionId || null,
        responsableId: entrada.responsableId || null,
        estado: entrada.estado?.trim() || 'Operativo',
      },
    });
  }

  async crearPlan(
    entrada: {
      nombre: string;
      tipoEquipo: string;
      frecuencia: Frecuencia;
      items: ItemChecklist[];
      areaIds?: string[];
      equipoIds?: string[];
      anticipacionDias?: number;
    },
    ambito?: Ambito,
  ) {
    const tipo = entrada.tipoEquipo.trim();
    const deLaSede = deEquipo(ambito);
    const equipos = await this.prisma.equipo.count({
      where: { deletedAt: null, ...deLaSede, tipo: { equals: tipo, mode: 'insensitive' } },
    });
    if (equipos === 0) {
      throw new HttpException(
        { code: 'conflict', message: 'Sin inventario de ese tipo no hay plan. Crea el equipo en Inventario primero.' },
        HttpStatus.CONFLICT,
      );
    }
    if (!entrada.items.some((item) => item.obligatorio)) {
      throw new HttpException(
        { code: 'validation_error', message: 'El checklist necesita al menos un ítem obligatorio.' },
        HttpStatus.BAD_REQUEST,
      );
    }
    const parametros = await this.parametros();
    const anticipacion = entrada.anticipacionDias ?? parametros.anticipacionOrdenesDias;
    // Normaliza al tipo tal como está en inventario (primer match).
    const muestra = await this.prisma.equipo.findFirst({
      where: { deletedAt: null, ...deLaSede, tipo: { equals: tipo, mode: 'insensitive' } },
      select: { tipo: true },
    });
    // Con límite (empresa externa o administrador de unas sedes) el plan es solo para sus equipos.
    let equipoIds = entrada.equipoIds ?? [];
    if (ambito) {
      const propios = await this.prisma.equipo.findMany({
        where: { deletedAt: null, ...deLaSede, tipo: { equals: tipo, mode: 'insensitive' } },
        select: { id: true },
      });
      const idsPropios = propios.map((fila) => fila.id);
      equipoIds = equipoIds.length ? equipoIds.filter((id) => idsPropios.includes(id)) : idsPropios;
      if (equipoIds.length === 0) {
        throw new HttpException(
          { code: 'conflict', message: 'Esos equipos no son de tu empresa.' },
          HttpStatus.CONFLICT,
        );
      }
    }
    return this.prisma.planPreventivo.create({
      data: {
        nombre: entrada.nombre.trim(),
        tipoEquipo: muestra?.tipo ?? tipo,
        frecuencia: entrada.frecuencia,
        anticipacionDias: Math.max(1, Math.min(90, Math.round(anticipacion))),
        checklist: {
          items: entrada.items,
          areaIds: entrada.areaIds ?? [],
          equipoIds,
        } as Prisma.InputJsonValue,
      },
    });
  }

  async planes(ambito?: Ambito) {
    const planes = await this.prisma.planPreventivo.findMany({
      where: { deletedAt: null },
      orderBy: { nombre: 'asc' },
      select: {
        id: true,
        nombre: true,
        tipoEquipo: true,
        frecuencia: true,
        anticipacionDias: true,
        checklist: true,
        activo: true,
      },
    });
    const conteo = await Promise.all(
      planes.map(async (plan) => {
        const detalle = leerPlan(plan.checklist);
        const equiposCubiertos = await this.prisma.equipo.count({
          where: {
            deletedAt: null,
            ...deEquipo(ambito),
            tipo: { equals: plan.tipoEquipo, mode: 'insensitive' },
            ...(detalle.equipoIds.length ? { id: { in: detalle.equipoIds } } : {}),
            ...(detalle.areaIds.length ? { areaId: { in: detalle.areaIds } } : {}),
          },
        });
        return { ...plan, equiposCubiertos, itemsChecklist: detalle.items.length };
      }),
    );
    // Con una empresa elegida (o fija) solo salen los planes que cubren equipos de esa empresa.
    return ambito ? conteo.filter((plan) => plan.equiposCubiertos > 0) : conteo;
  }

  async generar(ahora = new Date(), ambito?: Ambito) {
    const parametros = await this.parametros();
    const anticipacionGlobal = parametros.anticipacionOrdenesDias;
    const planes = await this.prisma.planPreventivo.findMany({ where: { activo: true, deletedAt: null } });
    const creadas: string[] = [];
    for (const plan of planes) {
      const anticipacion = plan.anticipacionDias || anticipacionGlobal;
      const detalle = leerPlan(plan.checklist);
      const equipos = await this.prisma.equipo.findMany({
        where: {
          deletedAt: null,
          ...deEquipo(ambito),
          tipo: { equals: plan.tipoEquipo, mode: 'insensitive' },
          ...(detalle.equipoIds.length ? { id: { in: detalle.equipoIds } } : {}),
          ...(detalle.areaIds.length ? { areaId: { in: detalle.areaIds } } : {}),
        },
      });
      for (const equipo of equipos) {
        const ultima = await this.prisma.ordenPreventiva.findFirst({
          where: { planId: plan.id, equipoId: equipo.id },
          orderBy: { fechaProgramada: 'desc' },
        });
        const fecha = ultima
          ? sumarFrecuencia(ultima.fechaProgramada, plan.frecuencia)
          : new Date(ahora.getTime() + anticipacion * 86_400_000);
        if (!dentroDeAnticipacion(fecha, ahora, anticipacion)) {
          continue;
        }
        const ya = await this.prisma.ordenPreventiva.findFirst({
          where: { planId: plan.id, equipoId: equipo.id, fechaProgramada: fecha },
        });
        if (ya) {
          continue;
        }
        const tecnico = await this.prisma.usuario.findFirst({
          where: {
            rol: 'TECNICO',
            activo: true,
            deletedAt: null,
            ...dondeAtiendenEquipo(equipo),
            niveles: { some: { nivel: 'N2' } },
          },
          select: { id: true },
        });
        const numero = await this.siguiente('PV');
        const orden = await this.prisma.ordenPreventiva.create({
          data: {
            numero,
            planId: plan.id,
            equipoId: equipo.id,
            fechaProgramada: fecha,
            tecnicoId: tecnico?.id,
            estado: tecnico ? 'ASIGNADA' : 'PROGRAMADA',
          },
        });
        creadas.push(orden.numero);
        const jefes = equipo.responsableId
          ? [{ id: equipo.responsableId }]
          : await this.prisma.usuario.findMany({
              where: {
                esJefeArea: true,
                activo: true,
                deletedAt: null,
                sedeId: equipo.sedeId,
                ...(equipo.areaId ? { areaId: equipo.areaId } : {}),
              },
              select: { id: true },
            });
        if (jefes.length) {
          await this.avisos.avisar({
            evento: 'preventivo_proximo',
            usuarios: jefes.map((jefe) => jefe.id),
            titulo: `Visita preventiva ${orden.numero}`,
            cuerpo: `El equipo se revisa el ${fecha.toLocaleDateString('es-CO')}.`,
            clave: () => `preventivo_proximo:${orden.id}`,
          });
        }
      }
    }
    return { creadas, anticipacion: anticipacionGlobal };
  }

  async calendario(mes: string, ambito?: Ambito) {
    const [anio, numero] = mes.split('-').map(Number);
    const inicio = new Date(anio, (numero || 1) - 1, 1);
    const fin = new Date(anio, numero || 1, 1);
    const ordenes = await this.prisma.ordenPreventiva.findMany({
      where: { fechaProgramada: { gte: inicio, lt: fin }, ...deOrden(ambito) },
      orderBy: { fechaProgramada: 'asc' },
      include: {
        equipo: {
          select: {
            tipo: true,
            placa: true,
            empresaCod: true,
            sede: { select: { nombre: true } },
            area: { select: { nombre: true } },
          },
        },
        tecnico: { select: { nombre: true } },
        actas: { select: { estado: true } },
      },
    });
    return ordenes.map((orden) => ({
      id: orden.id,
      numero: orden.numero,
      fecha: orden.fechaProgramada,
      estado: orden.actas.some((acta) => acta.estado === 'CERRADO_CON_ACTA' || acta.estado === 'CERRADO_SIN_FIRMA')
        ? 'CERRADA_CON_ACTA'
        : orden.estado,
      sede: nombreDeSede(orden.equipo),
      area: orden.equipo.area?.nombre ?? '',
      tipo: orden.equipo.tipo,
      placa: orden.equipo.placa,
      tecnico: orden.tecnico?.nombre ?? 'Sin técnico',
    }));
  }

  async orden(id: string, ambito?: Ambito) {
    const orden = await this.prisma.ordenPreventiva.findFirst({
      where: { id, ...deOrden(ambito) },
      include: {
        plan: true,
        equipo: {
          select: {
            id: true,
            sedeId: true,
            placa: true,
            tipo: true,
            serial: true,
            responsable: { select: { id: true, nombre: true } },
          },
        },
        tecnico: { select: { nombre: true } },
        actas: { orderBy: { version: 'desc' }, take: 1, select: { id: true, numero: true, estado: true } },
      },
    });
    if (!orden) {
      throw new HttpException({ code: 'not_found', message: 'No se encontró la orden.' }, HttpStatus.NOT_FOUND);
    }
    return { ...orden, plan: { ...orden.plan, detalle: leerPlan(orden.plan.checklist) } };
  }

  async ejecutar(actor: Principal, id: string, resultados: ResultadoItem[]) {
    const orden = await this.prisma.ordenPreventiva.findFirst({
      where: { id, ...this.deSuEmpresa(actor) },
      include: { plan: true, actas: true, equipo: { select: { responsableId: true } } },
    });
    if (!orden) {
      throw new HttpException({ code: 'not_found', message: 'No se encontró la orden.' }, HttpStatus.NOT_FOUND);
    }
    const ultima = [...orden.actas].sort((a, b) => b.version - a.version)[0];
    if (orden.estado === 'CERRADA_CON_ACTA' || (ultima && ultima.estado !== 'FIRMA_RECHAZADA')) {
      throw new HttpException(
        { code: 'conflict', message: 'Esta orden ya se ejecutó y tiene su acta.' },
        HttpStatus.CONFLICT,
      );
    }
    if (!orden.equipo.responsableId) {
      throw new HttpException(
        { code: 'conflict', message: 'Elige el responsable del equipo: esa persona firma el acta.' },
        HttpStatus.CONFLICT,
      );
    }
    const faltan = faltanObligatorios(leerPlan(orden.plan.checklist).items, resultados);
    if (faltan.length) {
      throw new HttpException(
        { code: 'conflict', message: `Faltan ítems obligatorios: ${faltan.join(', ')}` },
        HttpStatus.CONFLICT,
      );
    }
    await this.prisma.ordenPreventiva.update({
      where: { id },
      data: { resultados: resultados as unknown as Prisma.InputJsonValue, estado: 'PENDIENTE_DE_FIRMA' },
    });
    const acta = await this.actas.generar(actor, {
      ordenId: id,
      nuevaVersion: Boolean(ultima),
      diagnostico: 'Mantenimiento preventivo ejecutado',
      actividades: resultados
        .map((fila) => `${fila.itemId}: ${fila.valor ?? 'foto'}`)
        .join('. ')
        .slice(0, 2000),
      estadoFinal: 'Revisado',
    });
    return { estado: 'PENDIENTE_DE_FIRMA', faltan: 0, actaId: acta.id };
  }

  async reprogramar(actor: Principal, id: string, fecha: string, motivo: string) {
    if (!motivo.trim()) {
      throw new HttpException(
        { code: 'validation_error', message: 'La reprogramación exige un motivo.' },
        HttpStatus.BAD_REQUEST,
      );
    }
    const orden = await this.prisma.ordenPreventiva.findFirst({ where: { id, ...this.deSuEmpresa(actor) } });
    if (!orden) {
      throw new HttpException({ code: 'not_found', message: 'No se encontró la orden.' }, HttpStatus.NOT_FOUND);
    }
    if (orden.estado === 'PENDIENTE_DE_FIRMA' || orden.estado === 'CERRADA_CON_ACTA') {
      throw new HttpException(
        { code: 'conflict', message: 'Una orden ya ejecutada no se reprograma.' },
        HttpStatus.CONFLICT,
      );
    }
    const previas = Array.isArray(orden.reprogramaciones) ? orden.reprogramaciones : [];
    const nueva = new Date(fecha);
    await this.prisma.ordenPreventiva.update({
      where: { id },
      data: {
        fechaProgramada: nueva,
        estado: 'REPROGRAMADA',
        reprogramaciones: [
          ...previas,
          { fechaAnterior: orden.fechaProgramada, fechaNueva: nueva, motivo: motivo.trim(), usuarioId: actor.id },
        ] as Prisma.InputJsonValue,
      },
    });
    return { estado: 'REPROGRAMADA' };
  }

  async vencer(ahora = new Date()) {
    const vencidas = await this.prisma.ordenPreventiva.findMany({
      where: { fechaProgramada: { lt: ahora }, estado: { in: ['PROGRAMADA', 'ASIGNADA', 'REPROGRAMADA'] } },
      select: {
        id: true,
        numero: true,
        equipo: { select: { sedeId: true, empresaServidor: true, empresaCod: true } },
      },
    });
    if (!vencidas.length) {
      return { vencidas: 0 };
    }
    await this.prisma.ordenPreventiva.updateMany({
      where: { id: { in: vencidas.map((orden) => orden.id) } },
      data: { estado: 'VENCIDA' },
    });
    // Cada administrador se entera solo de las órdenes de los equipos de su empresa o de sus sedes.
    const porEmpresa = new Map<string, { equipo: (typeof vencidas)[number]['equipo']; numeros: string[] }>();
    for (const { equipo, numero } of vencidas) {
      const clave = [equipo.sedeId, equipo.empresaServidor, equipo.empresaCod].join('|');
      const grupo = porEmpresa.get(clave) ?? { equipo, numeros: [] };
      grupo.numeros.push(numero);
      porEmpresa.set(clave, grupo);
    }
    const destinatarios = new Map<string, Set<string>>();
    for (const { equipo, numeros } of porEmpresa.values()) {
      for (const id of await this.avisos.idsAdministradores([], equipo.sedeId, empresaDe(equipo))) {
        const propios = destinatarios.get(id) ?? new Set<string>();
        numeros.forEach((numero) => propios.add(numero));
        destinatarios.set(id, propios);
      }
    }
    for (const [adminId, numeros] of destinatarios) {
      await this.avisos.avisar({
        evento: 'orden_vencida',
        usuarios: [adminId],
        titulo: 'Órdenes preventivas vencidas',
        cuerpo: [...numeros].join(', '),
        clave: (destino) => `orden_vencida:${[...numeros].sort().join(',')}:${destino}`,
      });
    }
    return { vencidas: vencidas.length };
  }

  async correctivo(actor: Principal, ordenId: string, titulo: string, descripcion: string) {
    const orden = await this.prisma.ordenPreventiva.findFirst({
      where: { id: ordenId, ...this.deSuEmpresa(actor) },
      include: { equipo: { include: { sede: { select: { nombre: true } } } } },
    });
    if (!orden) {
      throw new HttpException({ code: 'not_found', message: 'No se encontró la orden.' }, HttpStatus.NOT_FOUND);
    }
    const categoria = await this.prisma.categoria.findFirst({ where: { deletedAt: null } });
    const prioridad = await this.prisma.prioridad.findFirst();
    if (!categoria || !prioridad || !orden.equipo.ubicacionId) {
      throw new HttpException(
        { code: 'conflict', message: 'Faltan catálogos o la ubicación del equipo.' },
        HttpStatus.CONFLICT,
      );
    }
    const numero = await this.siguiente('MA');
    const ticket = await this.prisma.ticket.create({
      data: {
        numero,
        tipo: 'CORRECTIVO',
        canalOrigen: 'WEB',
        solicitanteId: orden.equipo.responsableId ?? actor.id,
        categoriaId: categoria.id,
        titulo: titulo.trim(),
        descripcion: descripcion.trim(),
        sedeId: orden.equipo.sedeId,
        empresaServidor: orden.equipo.empresaServidor,
        empresaCod: orden.equipo.empresaCod,
        empresaNombre: orden.equipo.empresaCod ? orden.equipo.sede.nombre : null,
        ubicacionId: orden.equipo.ubicacionId,
        equipoId: orden.equipoId,
        prioridadId: prioridad.id,
        nivel: 'N2',
        responsableId: orden.tecnicoId,
        estado: 'ASIGNADO',
      },
    });
    await this.prisma.historial.create({
      data: {
        ticketId: ticket.id,
        ordenId,
        usuarioId: actor.id,
        tipo: 'correctivo_desde_orden',
        datosNuevos: { orden: orden.numero, equipoId: orden.equipoId },
      },
    });
    return { id: ticket.id, numero: ticket.numero };
  }

  async historialEquipo(equipoId: string, ambito?: Ambito) {
    const equipo = await this.prisma.equipo.findFirst({
      where: { id: equipoId, deletedAt: null, ...deEquipo(ambito) },
      select: {
        id: true,
        placa: true,
        serial: true,
        tipo: true,
        marca: true,
        modelo: true,
        estado: true,
        empresaCod: true,
        sede: { select: { nombre: true } },
        area: { select: { nombre: true } },
        empresa: { select: { codigo: true, nombre: true } },
      },
    });
    if (!equipo) {
      throw new HttpException({ code: 'not_found', message: 'No se encontró el equipo.' }, HttpStatus.NOT_FOUND);
    }
    const [ordenes, tickets] = await Promise.all([
      this.prisma.ordenPreventiva.findMany({
        where: { equipoId },
        orderBy: { fechaProgramada: 'desc' },
        include: {
          plan: { select: { nombre: true, frecuencia: true } },
          actas: { select: { id: true, numero: true, version: true, estado: true } },
        },
      }),
      this.prisma.ticket.findMany({
        where: { equipoId, deletedAt: null },
        orderBy: { fechaCreacion: 'desc' },
        select: { id: true, numero: true, titulo: true, estado: true, fechaCreacion: true },
      }),
    ]);
    return {
      equipo,
      preventivos: ordenes.map((orden) => ({
        id: orden.id,
        numero: orden.numero,
        estado: orden.estado,
        fecha: orden.fechaProgramada,
        plan: orden.plan.nombre,
        frecuencia: orden.plan.frecuencia,
        actas: orden.actas,
      })),
      correctivos: tickets,
    };
  }

  async medir(desde: string, hasta: string, ambito?: Ambito) {
    const inicio = new Date(desde);
    const fin = new Date(hasta);
    const ordenes = await this.prisma.ordenPreventiva.findMany({
      where: { fechaProgramada: { gte: inicio, lt: fin }, ...deOrden(ambito) },
      include: { actas: { select: { estado: true } } },
    });
    const conActa = ordenes.filter((orden) =>
      orden.actas.some((acta) => acta.estado === 'CERRADO_CON_ACTA' || acta.estado === 'CERRADO_SIN_FIRMA'),
    ).length;
    return { programadas: ordenes.length, conActa, porcentaje: cumplimiento(ordenes.length, conActa) };
  }

  async registrarDelegado(quien: Principal, delegadoId: string, areaId: string) {
    const actorId = quien.id;
    const actor = await this.prisma.usuario.findUnique({ where: { id: actorId } });
    if (!actor?.esJefeArea && actor?.rol !== 'ADMINISTRADOR') {
      throw new HttpException(
        { code: 'forbidden', message: 'Solo el jefe del área registra delegados.' },
        HttpStatus.FORBIDDEN,
      );
    }
    if (actor.esJefeArea && actor.rol !== 'ADMINISTRADOR' && actor.areaId !== areaId) {
      throw new HttpException({ code: 'forbidden', message: 'Solo puedes delegar en tu área.' }, HttpStatus.FORBIDDEN);
    }
    await this.exigirDelegacion(quien, delegadoId, areaId);
    return this.prisma.delegadoArea.upsert({
      where: { delegadoId_areaId: { delegadoId, areaId } },
      update: { activo: true, jefeId: actorId },
      create: { jefeId: actorId, delegadoId, areaId },
    });
  }

  /** Un administrador con límite solo delega entre su gente y en sus áreas. */
  private async exigirDelegacion(quien: Principal, delegadoId: string, areaId: string): Promise<void> {
    const ambito = quien.rol === 'ADMINISTRADOR' ? sedeDeAlcance(quien) : undefined;
    if (!ambito) return;
    const suGente = typeof ambito === 'string' ? { sedeId: ambito } : dePersona(ambito.empresas);
    const [persona, area] = await Promise.all([
      this.prisma.usuario.count({ where: { id: delegadoId, deletedAt: null, ...suGente } }),
      this.prisma.area.count({ where: { id: areaId, ...deArea(ambito) } }),
    ]);
    if (!persona || !area) {
      throw new HttpException(
        { code: 'forbidden', message: 'Solo puedes delegar en las personas y áreas de tus empresas.' },
        HttpStatus.FORBIDDEN,
      );
    }
  }

  delegados(areaId?: string, ambito?: Ambito) {
    return this.prisma.delegadoArea.findMany({
      where: {
        activo: true,
        delegado: { deletedAt: null },
        ...(areaId ? { areaId } : {}),
        ...(ambito ? { area: deArea(ambito) } : {}),
      },
      include: { delegado: { select: { nombre: true } }, area: { select: { nombre: true } } },
    });
  }

  /** Las órdenes que puede tocar quien actúa: las de su empresa externa o las de las sedes que maneja. */
  private deSuEmpresa(actor: Principal): Prisma.OrdenPreventivaWhereInput {
    return deOrden(sedeDeAlcance(actor));
  }

  private async siguiente(prefijo: string): Promise<string> {
    return this.prisma.$transaction(async (tx) => {
      await tx.consecutivo.upsert({ where: { prefijo }, update: {}, create: { prefijo, valor: 0 } });
      const fila = await tx.consecutivo.update({ where: { prefijo }, data: { valor: { increment: 1 } } });
      return `${prefijo}-${String(fila.valor).padStart(4, '0')}`;
    });
  }
}
