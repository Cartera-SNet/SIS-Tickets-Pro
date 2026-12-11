import { useSyncExternalStore } from 'react';

const CLAVE = 'sis-sonido';
const oyentes = new Set<() => void>();

function leer(): boolean {
  try {
    return localStorage.getItem(CLAVE) !== 'no';
  } catch {
    return true;
  }
}

let activo = leer();

/** ¿Suena el timbre cuando llega un aviso? Se recuerda en este navegador. */
export function sonidoActivo(): boolean {
  return activo;
}

export function cambiarSonido(valor: boolean): void {
  activo = valor;
  try {
    localStorage.setItem(CLAVE, valor ? 'si' : 'no');
  } catch {
    // Sin almacenamiento: el cambio dura hasta recargar.
  }
  oyentes.forEach((avisar) => avisar());
}

export function useSonido(): boolean {
  return useSyncExternalStore(
    (avisar) => {
      oyentes.add(avisar);
      return () => oyentes.delete(avisar);
    },
    () => activo,
  );
}
