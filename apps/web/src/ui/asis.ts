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

/** Marca para el administrador cuando la persona ya espera a un técnico; si no, nada. */
export function marcaTecnicoPedido(asisEstado?: string | null): string | null {
  if (asisEstado === 'TECNICO_SOLICITADO') return 'Necesita técnico';
  if (asisEstado === 'DERIVADO') return 'Necesita técnico';
  return null;
}
