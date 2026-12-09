import { redactarSecretos } from '../../adapters/redactar-url';

export type NivelDeLog = 'debug' | 'info' | 'warn' | 'error';

const LINEAS_DE_PILA = 8;

/** Quita contraseñas y claves de un texto antes de escribirlo en el log. */
export function limpiar(texto: string): string {
  return redactarSecretos(texto).replace(/(postgres(?:ql)?:\/\/[^:\s/@]+:)[^@\s]+@/gi, '$1***@');
}

export function describirError(error: unknown): { tipo: string; mensaje: string; pila?: string } {
  if (error instanceof Error) {
    return {
      tipo: error.name,
      mensaje: limpiar(error.message),
      pila: error.stack ? limpiar(error.stack.split('\n').slice(0, LINEAS_DE_PILA).join('\n')) : undefined,
    };
  }
  return { tipo: typeof error, mensaje: limpiar(String(error)) };
}

/**
 * Una línea de JSON por evento, con `level` y `message`: Railway la lee y muestra el nivel
 * (info, warn, error) en vez de pintar todo lo que sale por stderr como error.
 */
export function registrar(nivel: NivelDeLog, mensaje: string, campos: Record<string, unknown> = {}): void {
  const linea = JSON.stringify({
    level: nivel,
    message: limpiar(mensaje),
    ...campos,
    timestamp: new Date().toISOString(),
  });
  process.stdout.write(`${linea}\n`);
}
