/**
 * Los horarios de la mesa son de Colombia. Railway corre en UTC, así que se fija la zona del proceso antes de
 * usar cualquier fecha: «hoy», el mes y el horario hábil del ANS (8:00 a 17:00) se cuentan en hora de Bogotá.
 * Si el servidor ya trae una zona propia en la variable TZ, se respeta.
 */
export const ZONA_HORARIA = 'America/Bogota';
if (!process.env.TZ) process.env.TZ = ZONA_HORARIA;

/** Colombia no cambia de hora en el año: siempre UTC-5. */
const DESFASE_MS = 5 * 3_600_000;

/** Medianoche de hoy en hora de Colombia (como instante, para comparar con fechas guardadas). */
export function inicioDelDia(ahora: Date = new Date()): Date {
  const local = new Date(ahora.getTime() - DESFASE_MS);
  return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) + DESFASE_MS);
}

/** Primer instante del mes en hora de Colombia; `mesesDespues` = 1 da el inicio del mes siguiente. */
export function inicioDelMes(ahora: Date = new Date(), mesesDespues = 0): Date {
  const local = new Date(ahora.getTime() - DESFASE_MS);
  return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth() + mesesDespues, 1) + DESFASE_MS);
}
