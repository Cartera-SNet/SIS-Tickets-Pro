import type { Prisma } from '@prisma/client';
import { ESTADOS_TICKET, type EstadoTicket } from './maquina-estados';

export const ESTADOS_CERRADOS: EstadoTicket[] = ['CERRADO', 'CERRADO_CON_ACTA', 'CERRADO_SIN_FIRMA', 'CANCELADO', 'DESCARTADO'];

/** Estados en los que el equipo todavía trabaja el caso: aquí se puede escalar o gestionar. */
export const ESTADOS_EN_ATENCION: EstadoTicket[] = [
  'NUEVO',
  'EN_ATENCION_N1',
  'ESCALADO',
  'ASIGNADO',
  'EN_SITIO',
  'EN_PROCESO',
  'ESPERANDO_USUARIO',
  'ESPERANDO_REPUESTO',
  'REABIERTO',
];

export const estaCerrado = (estado: EstadoTicket) => ESTADOS_CERRADOS.includes(estado);
export const estaEnAtencion = (estado: EstadoTicket) => ESTADOS_EN_ATENCION.includes(estado);

export function dondeAbiertos(): Prisma.TicketWhereInput {
  return { estado: { notIn: [...ESTADOS_CERRADOS] } };
}

/**
 * Única regla de «sin asignar» (Inicio, bandeja, Asignación y avisos):
 * caso abierto, sin responsable y que ASIS no esté atendiendo.
 */
export function dondeSinAsignar(): Prisma.TicketWhereInput {
  return {
    ...dondeAbiertos(),
    responsableId: null,
    OR: [{ asisEstado: null }, { asisEstado: { not: 'ATENDIENDO' } }],
  };
}

export function dondeVencidos(ahora: Date): Prisma.TicketWhereInput {
  return { ...dondeAbiertos(), fechaObjetivoSolucion: { lt: ahora } };
}

export function dondeMios(usuarioId: string): Prisma.TicketWhereInput {
  return { OR: [{ responsableId: usuarioId }, { solicitanteId: usuarioId }] };
}

export function dondeAsignados(usuarioId: string): Prisma.TicketWhereInput {
  return { ...dondeAbiertos(), responsableId: usuarioId };
}

/** Reglas compartidas por los contadores del inicio y la bandeja que abren. */
const VISTAS = {
  mios: (id: string) => dondeMios(id),
  vencidos: (_id: string, ahora: Date) => dondeVencidos(ahora),
  'sin-asignar': () => dondeSinAsignar(),
  abiertos: () => dondeAbiertos(),
  escalados: () => ({ ...dondeAbiertos(), nivel: { in: ['N2', 'N3'] } }),
  'piden-tecnico': () => ({
    ...dondeAbiertos(),
    responsableId: null,
    asisEstado: { in: ['TECNICO_SOLICITADO', 'DERIVADO'] },
  }),
  confirmar: () => ({ estado: { in: ['VALIDACION', 'RESUELTO'] } }),
  asignados: (id: string) => dondeAsignados(id),
  'asignados-vencidos': (id: string, ahora: Date) => ({ ...dondeVencidos(ahora), responsableId: id }),
  'asignados-por-vencer': (id: string, ahora: Date) => ({
    ...dondeAsignados(id),
    fechaObjetivoSolucion: { gte: ahora, lte: new Date(ahora.getTime() + 24 * 60 * 60 * 1000) },
  }),
  proximos: (_id: string, ahora: Date) => ({
    ...dondeAbiertos(),
    fechaObjetivoSolucion: { not: null, lte: new Date(ahora.getTime() + 48 * 60 * 60 * 1000) },
  }),
} satisfies Record<string, (id: string, ahora: Date) => Prisma.TicketWhereInput>;

export type VistaRapida = keyof typeof VISTAS;

export function vistaValida(valor?: string): VistaRapida | undefined {
  return valor && Object.hasOwn(VISTAS, valor) ? (valor as VistaRapida) : undefined;
}

export function dondeVista(vista: VistaRapida, usuarioId: string, ahora: Date): Prisma.TicketWhereInput {
  return VISTAS[vista](usuarioId, ahora);
}

export function estadoValido(valor?: string): EstadoTicket | undefined {
  return (ESTADOS_TICKET as readonly string[]).includes(valor ?? '') ? (valor as EstadoTicket) : undefined;
}

export function ordenDeBandeja(columna?: string, sentido?: string): Prisma.TicketOrderByWithRelationInput[] {
  const dir: Prisma.SortOrder = sentido === 'desc' ? 'desc' : 'asc';
  const columnas: Record<string, Prisma.TicketOrderByWithRelationInput> = {
    numero: { numero: dir },
    titulo: { titulo: dir },
    categoria: { categoria: { nombre: dir } },
    nivel: { nivel: dir },
    responsable: { responsable: { nombre: dir } },
    ans: { fechaObjetivoSolucion: { sort: dir, nulls: 'last' } },
    estado: { estado: dir },
  };
  const elegida = columna && Object.hasOwn(columnas, columna) ? columnas[columna] : undefined;
  return [...(elegida ? [elegida] : []), { fechaCreacion: 'desc' }, { id: 'desc' }];
}
