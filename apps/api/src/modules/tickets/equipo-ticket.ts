import type { Prisma } from '@prisma/client';

const SIN_SERIAL = /^(to be filled.*|default string|system serial number|none|n\/a|na|0+|unknown)$/i;

/** Busca en el inventario de la sede el equipo que reportó el computador de la persona. */
export function dondeEquipoDetectado(
  sedeId: string,
  serial?: string | null,
  nombre?: string | null,
): Prisma.EquipoWhereInput | null {
  const serie = serial?.trim() ?? '';
  const equipo = nombre?.trim() ?? '';
  const OR: Prisma.EquipoWhereInput[] = [];
  if (serie.length >= 3 && !SIN_SERIAL.test(serie)) {
    OR.push({ serial: { equals: serie, mode: 'insensitive' } }, { placa: { equals: serie, mode: 'insensitive' } });
  }
  if (equipo.length >= 3) OR.push({ placa: { equals: equipo, mode: 'insensitive' } });
  return OR.length ? { sedeId, deletedAt: null, OR } : null;
}

export function nombreDeEquipo(equipo: { tipo: string; placa?: string | null }): string {
  return [equipo.tipo, equipo.placa].filter(Boolean).join(' · ');
}

export function dondeBuscarEquipos(sedeId: string, texto?: string): Prisma.EquipoWhereInput {
  const q = texto?.trim();
  if (!q) return { sedeId, deletedAt: null };
  const contiene = { contains: q, mode: 'insensitive' as const };
  return {
    sedeId,
    deletedAt: null,
    OR: [{ placa: contiene }, { serial: contiene }, { tipo: contiene }, { marca: contiene }, { modelo: contiene }],
  };
}
