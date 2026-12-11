import { useSyncExternalStore } from 'react';

export type TemaColor = 'claro' | 'oscuro';

const CLAVE = 'sis-tema';
const oyentes = new Set<() => void>();

function leer(): TemaColor {
  try {
    return localStorage.getItem(CLAVE) === 'oscuro' ? 'oscuro' : 'claro';
  } catch {
    return 'claro';
  }
}

let actual: TemaColor = 'claro';

export function aplicarTema(tema: TemaColor = leer()) {
  actual = tema;
  document.documentElement.dataset.tema = tema;
}

export function cambiarTema(tema: TemaColor) {
  aplicarTema(tema);
  try {
    localStorage.setItem(CLAVE, tema);
  } catch {
    // Sin almacenamiento: el cambio dura hasta recargar.
  }
  oyentes.forEach((avisar) => avisar());
}

export function useTemaColor(): TemaColor {
  return useSyncExternalStore(
    (avisar) => {
      oyentes.add(avisar);
      return () => oyentes.delete(avisar);
    },
    () => actual,
  );
}
