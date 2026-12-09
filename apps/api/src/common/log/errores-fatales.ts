import { describirError, registrar } from './registro';

/**
 * Fallo que no se puede recuperar: queda una línea clara en el log y el proceso termina
 * para que el host (Railway) lo reinicie.
 */
export function morir(mensaje: string, error: unknown): never {
  const causa = describirError(error);
  registrar('error', `${mensaje}: ${causa.mensaje}`, { evento: 'error_fatal', tipo: causa.tipo, pila: causa.pila });
  process.exit(1);
}

// Este archivo se importa primero en main.ts para que también cubra fallos al cargar los demás módulos
// (por ejemplo, una variable obligatoria que falta).
process.on('unhandledRejection', (motivo) => morir('Promesa rechazada sin manejar', motivo));
process.on('uncaughtException', (error) => morir('Excepción sin capturar', error));
