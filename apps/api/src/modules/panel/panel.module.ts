import { SEDE_INEXISTENTE, dondeEmpresaCod, sedeDeAlcance } from '../auth/alcance-empresa';
import { dondeAsignados, dondeSinAsignar, dondeVista } from '../tickets/bandeja';
import { dondeVistaActa } from '../actas/alcance-actas';
import { inicioDelDia, inicioDelMes } from '../../config/zona-horaria';
import { Controller, Get, Injectable, Module, Query, Req, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import { PrismaService } from '../../prisma/prisma.service';
import { AuthModule } from '../auth/auth.module';
import { CualquierPermiso, PermisoGuard } from '../auth/permiso.guard';
import { SesionGuard } from '../auth/sesion.guard';
import type { Principal, RolAcceso } from '../auth/reglas-acceso';
import { CERRADOS_PANEL, ordenarPorUrgencia, resumenDeAtencion, etiquetaEquipo } from './panel-personal';

const CERRADOS = ['CERRADO', 'CERRADO_CON_ACTA', 'CERRADO_SIN_FIRMA', 'CANCELADO', 'DESCARTADO'] as const;

@Injectable()
export class PanelService {
  constructor(private readonly prisma: PrismaService) {}

  async resumen(sedeId?: string) {
    const porSede = sedeId ? { sedeId } : {};
    const ahora = new Date();
    const inicioDia = inicioDelDia(ahora);
    const inicioMes = inicioDelMes(ahora);
    const hace30 = new Date(ahora.getTime() - 30 * 24 * 60 * 60 * 1000);
    const abiertos = await this.prisma.ticket.count({
      where: { deletedAt: null, ...porSede, estado: { notIn: [...CERRADOS] } },
    });
    const enNivelAlto = await this.prisma.ticket.count({
      where: { deletedAt: null, ...porSede, ...dondeVista('escalados', '', ahora) },
    });
    // Casos que la persona dio por resueltos con la guía de ASIS hoy (hora de Colombia), de la empresa que se mira.
    const resueltosPorIaHoy = await this.prisma.ticket.count({
      where: { deletedAt: null, ...porSede, asisEstado: 'RESUELTO', fechaResolucion: { gte: inicioDia } },
    });
    // Actas y preventivos también se miran por empresa (los de otra empresa no cuentan).
    const deActa = sedeId ? { OR: [{ ticket: { sedeId } }, { orden: { equipo: { sedeId } } }] } : {};
    const deOrden = sedeId ? { equipo: { sedeId } } : {};
    const delMes = { gte: inicioMes, lt: inicioDelMes(ahora, 1) };
    const actasPendientes = await this.prisma.acta.count({ where: { ...dondeVistaActa('pendientes', ''), ...deActa } });
    const programadas = await this.prisma.ordenPreventiva.count({
      where: { fechaProgramada: delMes, ...deOrden },
    });
    const conActa = await this.prisma.ordenPreventiva.count({
      where: { fechaProgramada: delMes, actas: { some: { estado: { in: ['CERRADO_CON_ACTA', 'CERRADO_SIN_FIRMA'] } } }, ...deOrden },
    });
    const porCategoria = await this.prisma.ticket.groupBy({
      by: ['categoriaId'],
      where: { deletedAt: null, ...porSede, fechaCreacion: { gte: hace30 }, categoriaId: { not: null } },
      _count: { _all: true },
    });
    const categorias = await this.prisma.categoria.findMany({
      where: { id: { in: porCategoria.map((fila) => fila.categoriaId).filter((id): id is string => Boolean(id)) } },
      select: { id: true, nombre: true },
    });
    const nombres = new Map(categorias.map((categoria) => [categoria.id, categoria.nombre]));
    const porNivel = await this.prisma.ticket.groupBy({
      by: ['nivel'],
      where: { deletedAt: null, ...porSede, estado: { notIn: [...CERRADOS] } },
      _count: { _all: true },
    });
    const descartados = await this.prisma.ticket.count({
      where: { estado: 'DESCARTADO', deletedAt: null, ...porSede },
    });
    const proximos = await this.prisma.ticket.findMany({
      where: {
        deletedAt: null,
        ...porSede,
        ...dondeVista('proximos', '', ahora),
      },
      orderBy: { fechaObjetivoSolucion: 'asc' },
      take: 8,
      select: { id: true, numero: true, titulo: true, nivel: true, fechaObjetivoSolucion: true },
    });
    return {
      abiertos,
      resueltosPorIaHoy,
      enN2N3: enNivelAlto,
      actasPendientes,
      preventivos: {
        programadas,
        conActa,
        porcentaje: programadas ? Math.round((conActa / programadas) * 1000) / 10 : 0,
      },
      porCategoria: porCategoria.map((fila) => ({
        categoria: nombres.get(fila.categoriaId ?? '') ?? 'Sin categoría',
        total: fila._count._all,
      })),
      porNivel: porNivel.map((fila) => ({ nivel: fila.nivel, total: fila._count._all })),
      descartados,
      proximos,
    };
  }
  /** Panel de inicio de cada persona según su rol: solo lo suyo (administrador: lo de toda la mesa). */
  async mio(principal: Principal, sedeId?: string, empresaCod?: string) {
    const ahora = new Date();
    if (principal.rol === 'SOLICITANTE') return this.paraSolicitante(principal, ahora);
    if (principal.rol === 'TECNICO') return this.paraTecnico(principal, ahora, sedeId, empresaCod);
    return this.paraAdministrador(ahora, sedeId, Boolean(principal.externa));
  }

  private async paraSolicitante(principal: Principal, ahora: Date) {
    const base = { deletedAt: null, solicitanteId: principal.id };
    const [abiertos, esperanConfirmacion, recientes] = await Promise.all([
      this.prisma.ticket.count({ where: { ...base, estado: { notIn: [...CERRADOS_PANEL] } } }),
      this.prisma.ticket.count({ where: { ...base, ...dondeVista('confirmar', principal.id, ahora) } }),
      this.prisma.ticket.findMany({
        where: base,
        orderBy: { fechaCreacion: 'desc' },
        take: 6,
        select: {
          id: true,
          numero: true,
          titulo: true,
          estado: true,
          nivel: true,
          fechaCreacion: true,
          responsable: { select: { nombre: true } },
          asisEstado: true,
        },
      }),
    ]);
    return {
      rol: 'SOLICITANTE' as const,
      abiertos,
      esperanConfirmacion,
      recientes: recientes.map((fila) => ({
        id: fila.id,
        numero: fila.numero,
        titulo: fila.titulo,
        estado: fila.estado,
        nivel: fila.nivel,
        fechaCreacion: fila.fechaCreacion,
        responsableNombre: fila.responsable?.nombre ?? null,
        asisEstado: fila.asisEstado,
      })),
      generado: ahora.toISOString(),
    };
  }

  private async paraTecnico(principal: Principal, ahora: Date, sedeId?: string, empresaCod?: string) {
    const hasta = new Date(ahora.getTime() + 7 * 24 * 60 * 60 * 1000);
    const [mios, actasPorFirmar, preventivos] = await Promise.all([
      this.prisma.ticket.findMany({
        where: {
          deletedAt: null,
          ...dondeAsignados(principal.id),
          ...(sedeId ? { sedeId } : {}),
          ...(dondeEmpresaCod(empresaCod) ?? {}),
        },
        select: { id: true, numero: true, titulo: true, nivel: true, estado: true, fechaObjetivoSolucion: true },
      }),
      this.prisma.acta.count({
        where: {
          AND: [
            dondeVistaActa('por-firmar', principal.id),
            ...(sedeId ? [{ OR: [{ ticket: { sedeId } }, { orden: { equipo: { sedeId } } }] }] : []),
          ],
        },
      }),
      this.prisma.ordenPreventiva.findMany({
        where: {
          tecnicoId: principal.id,
          ...(sedeId ? { equipo: { sedeId } } : {}),
          estado: { in: ['PROGRAMADA', 'ASIGNADA', 'EN_EJECUCION', 'REPROGRAMADA', 'VENCIDA'] },
          fechaProgramada: { lte: hasta },
        },
        orderBy: { fechaProgramada: 'asc' },
        take: 6,
        select: {
          id: true,
          numero: true,
          fechaProgramada: true,
          estado: true,
          equipo: { select: { placa: true, serial: true, tipo: true } },
        },
      }),
    ]);
    const resumen = resumenDeAtencion(mios, ahora);
    return {
      rol: 'TECNICO' as const,
      asignados: resumen.total,
      vencidos: resumen.vencidos,
      porVencer: resumen.porVencer,
      actasPorFirmar,
      paraAtender: ordenarPorUrgencia(mios).slice(0, 6),
      preventivos: preventivos.map((orden) => ({
        id: orden.id,
        numero: orden.numero,
        fechaProgramada: orden.fechaProgramada,
        estado: orden.estado,
        equipo: etiquetaEquipo(orden.equipo),
      })),
      generado: ahora.toISOString(),
    };
  }

  private async paraAdministrador(ahora: Date, sedeId?: string, externa = false) {
    // El administrador de una empresa externa solo ve a los técnicos de su empresa.
    const deSusTecnicos = externa && sedeId ? { externa: true, sedeId } : {};
    const abiertos = { deletedAt: null, ...(sedeId ? { sedeId } : {}), estado: { notIn: [...CERRADOS_PANEL] } };
    const sinAtendedor = dondeSinAsignar();
    const [sinAsignar, sinAsignarLista, pidenTecnico, vencidos, firmasRechazadas, tecnicos, tecnicosSinNivel] =
      await Promise.all([
        this.prisma.ticket.count({ where: { ...abiertos, ...sinAtendedor } }),
        this.prisma.ticket.findMany({
          where: { ...abiertos, ...sinAtendedor },
          orderBy: [{ nivel: 'desc' }, { fechaCreacion: 'asc' }],
          take: 6,
          select: {
            id: true,
            numero: true,
            titulo: true,
            nivel: true,
            estado: true,
            asisEstado: true,
            fechaObjetivoSolucion: true,
          },
        }),
        // Casos donde la persona pidió técnico (o ASIS lo derivó) y todavía nadie los atiende.
        this.prisma.ticket.count({
          where: { ...abiertos, ...dondeVista('piden-tecnico', '', ahora) },
        }),
        this.prisma.ticket.count({ where: { ...abiertos, ...dondeVista('vencidos', '', ahora) } }),
        this.prisma.acta
          .findMany({
            where: {
              AND: [
                dondeVistaActa('rechazadas', ''),
                ...(sedeId ? [{ OR: [{ ticket: { sedeId } }, { orden: { equipo: { sedeId } } }] }] : []),
              ],
            },
            select: { id: true, ticketId: true, ordenId: true },
          })
          .then((filas) => new Set(filas.map((fila) => fila.ticketId ?? fila.ordenId ?? fila.id)).size),
        this.prisma.usuario.findMany({
          where: { rol: 'TECNICO', activo: true, deletedAt: null, ...deSusTecnicos },
          select: { id: true, nombre: true },
          orderBy: { nombre: 'asc' },
        }),
        this.prisma.usuario.count({
          where: { rol: 'TECNICO', activo: true, deletedAt: null, niveles: { none: {} }, ...deSusTecnicos },
        }),
      ]);
    const cargas = await this.prisma.ticket.groupBy({
      by: ['responsableId'],
      where: { ...abiertos, responsableId: { in: tecnicos.map((tecnico) => tecnico.id) } },
      _count: { _all: true },
    });
    const abiertosPor = new Map(cargas.map((fila) => [fila.responsableId, fila._count._all]));
    return {
      rol: 'ADMINISTRADOR' as const,
      sinAsignar,
      pidenTecnico,
      vencidos,
      firmasRechazadas,
      tecnicosSinNivel,
      sinAsignarLista,
      carga: tecnicos
        .map((tecnico) => ({ nombre: tecnico.nombre, abiertos: abiertosPor.get(tecnico.id) ?? 0 }))
        .sort((a, b) => b.abiertos - a.abiertos)
        .slice(0, 8),
      generado: ahora.toISOString(),
    };
  }
}

/** La empresa elegida en el panel: solo se acepta un identificador válido. */
function sedeValida(valor?: string): string | undefined {
  return valor && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(valor) ? valor : undefined;
}

@Controller('api/panel')
@UseGuards(SesionGuard, PermisoGuard)
export class PanelController {
  constructor(private readonly panel: PanelService) {}

  @Get()
  @CualquierPermiso('reportes.ver')
  resumen(@Req() peticion: Request, @Query('sede') sede?: string) {
    // Quien es de una empresa externa solo ve el resumen de su empresa.
    const usuario = peticion.usuario;
    if (usuario?.externa) return this.panel.resumen(usuario.sedeId || SEDE_INEXISTENTE);
    return this.panel.resumen(sedeValida(sede));
  }

  /** Panel de inicio propio: lo puede pedir cualquier persona con sesión, cada una ve lo de su rol. */
  @Get('mio')
  mio(@Req() peticion: Request, @Query('sede') sede?: string, @Query('empresa') empresa?: string) {
    const usuario = peticion.usuario!;
    return this.panel.mio(
      {
        id: usuario.id,
        rol: usuario.rol as RolAcceso,
        sedeId: usuario.sedeId,
        niveles: usuario.niveles,
        externa: usuario.externa,
      },
      usuario.rol === 'SOLICITANTE' ? undefined : sedeDeAlcance(usuario, sede),
      usuario.rol === 'TECNICO' ? empresa : undefined,
    );
  }
}

@Module({
  imports: [AuthModule],
  controllers: [PanelController],
  providers: [PanelService],
})
export class PanelModule {}
