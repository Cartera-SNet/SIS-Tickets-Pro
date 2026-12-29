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

export type VistaRapida = 'mios' | 'vencidos' | 'sin-asignar';

export function vistaValida(valor?: string): VistaRapida | undefined {
  return valor === 'mios' || valor === 'vencidos' || valor === 'sin-asignar' ? valor : undefined;
}

export function dondeVista(vista: VistaRapida, usuarioId: string, ahora: Date): Prisma.TicketWhereInput {
  if (vista === 'mios') return dondeMios(usuarioId);
  if (vista === 'vencidos') return dondeVencidos(ahora);
  return dondeSinAsignar();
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
