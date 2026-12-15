/** Cuentas del panel de inicio de cada persona. Son funciones puras para poder probarlas sin base de datos. */

export const CERRADOS_PANEL = ['CERRADO', 'CERRADO_CON_ACTA', 'CERRADO_SIN_FIRMA', 'CANCELADO', 'DESCARTADO'] as const;

export type FilaTicket = {
  id: string;
  numero: string;
  titulo: string;
  nivel: string;
  estado: string;
  fechaObjetivoSolucion: Date | null;
};

const VEINTICUATRO_HORAS = 24 * 60 * 60 * 1000;

/** Vencido: la fecha límite de solución ya pasó. */
export function estaVencido(fila: Pick<FilaTicket, 'fechaObjetivoSolucion'>, ahora: Date): boolean {
  return Boolean(fila.fechaObjetivoSolucion && fila.fechaObjetivoSolucion.getTime() < ahora.getTime());
}

/** Por vencer: todavía está a tiempo pero la fecha límite cae en las próximas 24 horas. */
export function venceEnVeinticuatroHoras(fila: Pick<FilaTicket, 'fechaObjetivoSolucion'>, ahora: Date): boolean {
  if (!fila.fechaObjetivoSolucion) return false;
  const falta = fila.fechaObjetivoSolucion.getTime() - ahora.getTime();
  return falta >= 0 && falta <= VEINTICUATRO_HORAS;
}

/** Lo más urgente primero: los vencidos y los que vencen antes; los que no tienen fecha, al final. */
export function ordenarPorUrgencia<T extends Pick<FilaTicket, 'fechaObjetivoSolucion'>>(filas: T[]): T[] {
  return [...filas].sort((a, b) => {
    const x = a.fechaObjetivoSolucion?.getTime() ?? Number.POSITIVE_INFINITY;
    const y = b.fechaObjetivoSolucion?.getTime() ?? Number.POSITIVE_INFINITY;
    return x - y;
  });
}

export function resumenDeAtencion(filas: FilaTicket[], ahora: Date) {
  return {
    total: filas.length,
    vencidos: filas.filter((fila) => estaVencido(fila, ahora)).length,
    porVencer: filas.filter((fila) => venceEnVeinticuatroHoras(fila, ahora)).length,
  };
}

export function etiquetaEquipo(equipo: { placa: string | null; serial: string | null; tipo: string } | null): string {
  if (!equipo) return 'Equipo';
  return equipo.placa || equipo.serial || equipo.tipo;
}
