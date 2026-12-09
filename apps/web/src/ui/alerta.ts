import { useCallback } from 'react';
import Swal from 'sweetalert2';

export type TipoAlerta = 'warning' | 'error' | 'success' | 'info';

const TITULO_POR_TIPO: Record<TipoAlerta, string> = {
  warning: 'Atención',
  error: 'No se pudo completar',
  success: 'Listo',
  info: 'Información',
};

export function mostrarAlerta(mensaje: string, tipo: TipoAlerta = 'warning', titulo?: string) {
  return Swal.fire({
    icon: tipo,
    title: titulo ?? TITULO_POR_TIPO[tipo],
    text: mensaje,
    confirmButtonText: 'Entendido',
    background: '#131c2e',
    color: '#e6edf3',
    confirmButtonColor: '#2d9b8f',
  });
}

/**
 * Reemplaza el antiguo banner amarillo (`aviso-db`) por SweetAlert2.
 * Un texto vacío no muestra nada, así que `alertar('')` sirve para limpiar.
 */
export function useAlerta() {
  return useCallback((mensaje: string, tipo: TipoAlerta = 'warning') => {
    if (!mensaje) {
      return;
    }
    void mostrarAlerta(mensaje, tipo);
  }, []);
}
