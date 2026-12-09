import Swal from 'sweetalert2';

type TipoAlerta = 'warning' | 'error' | 'success' | 'info';

export function mostrarAlerta(mensaje: string, tipo: TipoAlerta = 'warning', titulo?: string) {
  const tituloPorTipo: Record<TipoAlerta, string> = {
    warning: 'Atención',
    error: 'No se pudo completar',
    success: 'Listo',
    info: 'Información',
  };
  return Swal.fire({
    icon: tipo,
    title: titulo ?? tituloPorTipo[tipo],
    text: mensaje,
    confirmButtonText: 'Entendido',
    background: '#131c2e',
    color: '#e6edf3',
    confirmButtonColor: '#2d9b8f',
  });
}
