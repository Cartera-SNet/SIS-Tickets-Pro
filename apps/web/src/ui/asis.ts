/** Cómo va la atención de ASIS en un ticket que abrió un solicitante. */
export type EstadoAsis = 'ATENDIENDO' | 'TECNICO_SOLICITADO' | 'DERIVADO' | 'RESUELTO';

/** Texto de «Quién atiende»: el técnico si ya hay uno; si no, ASIS o la espera de un técnico. */
export function quienAtiende(entrada: { responsable?: string | null; asisEstado?: string | null }): string {
  if (entrada.responsable) return entrada.responsable;
  switch (entrada.asisEstado) {
    case 'ATENDIENDO':
    case 'RESUELTO':
      return 'Asistente de IA';
    case 'TECNICO_SOLICITADO':
    case 'DERIVADO':
      return 'En espera de un técnico';
    default:
      return 'Aún sin asignar';
  }
}

export function enMayusculas(texto: string): string {
  return texto.toLocaleUpperCase('es-CO');
}
