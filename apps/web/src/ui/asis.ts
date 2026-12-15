/** Cómo va la atención de ASIS en un ticket que abrió un solicitante. */
export type EstadoAsis = 'ATENDIENDO' | 'TECNICO_SOLICITADO' | 'DERIVADO' | 'RESUELTO';

/** Texto de «Quién atiende»: el técnico si ya hay uno; si no, ASIS o la espera de un técnico. */
export function quienAtiende(entrada: { responsable?: string | null; asisEstado?: string | null }): string {
  if (entrada.responsable) return entrada.responsable;
  // Mientras no haya un técnico a cargo, quien atiende es ASIS (aunque ya se haya pedido un técnico).
  return entrada.asisEstado ? 'Asistente de IA' : 'Aún sin asignar';
}

export function enMayusculas(texto: string): string {
  return texto.toLocaleUpperCase('es-CO');
}
