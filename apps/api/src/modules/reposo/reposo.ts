/**
 * Modo reposo: pensado para hosts que duermen el servicio cuando no recibe tráfico saliente
 * (por ejemplo Railway Serverless). La cola de trabajos y los temporizadores consultan la base
 * de datos sin parar, y eso mantendría el servicio despierto para siempre.
 */
export type ConfigReposo = { activo: boolean; minutos: number };

const MINUTOS_POR_DEFECTO = 3;

export function configuracionReposo(fuente: NodeJS.ProcessEnv = process.env): ConfigReposo {
  const activo = ['true', '1', 'si', 'sí'].includes((fuente.MODO_REPOSO ?? '').trim().toLowerCase());
  const pedidos = Number(fuente.REPOSO_MINUTOS);
  const minutos = Number.isFinite(pedidos) && pedidos > 0 ? pedidos : MINUTOS_POR_DEFECTO;
  return { activo, minutos };
}

export function estaInactivo(ultimaActividad: number, ahora: number, minutos: number): boolean {
  return ahora - ultimaActividad >= minutos * 60_000;
}

/** Las sondas de vida no cuentan como uso: no deben impedir que el servicio descanse. */
export function esSonda(ruta: string): boolean {
  return ruta === '/health' || ruta === '/api/health';
}
