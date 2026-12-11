import { useCallback, useEffect, useRef } from 'react';

/** Trazo de la firma: funciona con dedo, lápiz o ratón y en cualquier tamaño de pantalla. */
export function useLienzoFirma(habilitado: boolean) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  const dibujado = useRef(false);

  const limpiar = useCallback(() => {
    const canvas = ref.current;
    const contexto = canvas?.getContext('2d');
    if (!canvas || !contexto) {
      return;
    }
    contexto.fillStyle = '#ffffff';
    contexto.fillRect(0, 0, canvas.width, canvas.height);
    contexto.beginPath();
    dibujado.current = false;
  }, []);

  useEffect(() => {
    const canvas = ref.current;
    const contexto = canvas?.getContext('2d');
    if (!canvas || !contexto) {
      return;
    }
    contexto.strokeStyle = '#111111';
    contexto.lineWidth = 2.4;
    contexto.lineCap = 'round';
    contexto.lineJoin = 'round';
    let activo = false;
    // El lienzo se estira según la pantalla: se convierte la posición a sus medidas reales.
    const punto = (evento: PointerEvent) => {
      const recta = canvas.getBoundingClientRect();
      return {
        x: ((evento.clientX - recta.left) * canvas.width) / recta.width,
        y: ((evento.clientY - recta.top) * canvas.height) / recta.height,
      };
    };
    const empezar = (evento: PointerEvent) => {
      if (!habilitado) {
        return;
      }
      activo = true;
      const p = punto(evento);
      contexto.beginPath();
      contexto.moveTo(p.x, p.y);
    };
    const mover = (evento: PointerEvent) => {
      if (!activo || !habilitado) {
        return;
      }
      const p = punto(evento);
      contexto.lineTo(p.x, p.y);
      contexto.stroke();
      dibujado.current = true;
    };
    const soltar = () => {
      activo = false;
    };
    canvas.addEventListener('pointerdown', empezar);
    canvas.addEventListener('pointermove', mover);
    canvas.addEventListener('pointerup', soltar);
    canvas.addEventListener('pointerleave', soltar);
    return () => {
      canvas.removeEventListener('pointerdown', empezar);
      canvas.removeEventListener('pointermove', mover);
      canvas.removeEventListener('pointerup', soltar);
      canvas.removeEventListener('pointerleave', soltar);
    };
  });

  /** Sin trazo no se envía imagen: el acta lo dice en vez de mostrar un cuadro en blanco. */
  const imagen = useCallback(() => (dibujado.current ? ref.current?.toDataURL('image/png') : undefined), []);

  return { ref, limpiar, imagen };
}
