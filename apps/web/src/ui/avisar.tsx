import { useToasts } from './Toasts';

/** Muestra una sola alerta flotante y enfoca el campo pendiente (sin banners duplicados). */
export function useAvisarEnVista() {
  const { mostrar } = useToasts();

  return (mensaje: string, anclaId?: string) => {
    mostrar({
      id: `validacion-${mensaje.slice(0, 48)}`,
      titulo: mensaje,
      cuerpo: 'Puedes corregirlo aquí mismo, sin subir al inicio.',
      tono: 'aviso',
      silent: true,
    });
    window.requestAnimationFrame(() => {
      if (!anclaId) {
        return;
      }
      const ancla = document.getElementById(anclaId);
      ancla?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      if (ancla instanceof HTMLTextAreaElement || ancla instanceof HTMLInputElement) {
        ancla.focus();
      }
    });
  };
}
