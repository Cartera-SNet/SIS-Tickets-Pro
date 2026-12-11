import { useEffect, useState } from 'react';

/** Tamaño de letra base del diseño (15 px a 1440 de ancho). */
const BASE = 15;

/** Lee el tamaño real de la letra raíz (la página lo ajusta según el ancho de la pantalla). */
export function leerEscala(): number {
  if (typeof document === 'undefined') return 1;
  const px = Number.parseFloat(getComputedStyle(document.documentElement).fontSize);
  return Number.isFinite(px) && px > 0 ? px / BASE : 1;
}

/**
 * Escala de la interfaz: 1 equivale al diseño base. Los componentes de antd usan medidas en píxeles,
 * así que las multiplicamos por este valor para que se vean iguales de proporcionadas que el resto.
 */
export function useEscala(): number {
  const [escala, setEscala] = useState(leerEscala);
  useEffect(() => {
    let espera: number | undefined;
    const actualizar = () => {
      window.clearTimeout(espera);
      espera = window.setTimeout(() => {
        const nueva = Math.round(leerEscala() * 100) / 100;
        setEscala((actual) => (Math.abs(actual - nueva) < 0.005 ? actual : nueva));
      }, 120);
    };
    window.addEventListener('resize', actualizar);
    return () => {
      window.removeEventListener('resize', actualizar);
      window.clearTimeout(espera);
    };
  }, []);
  return escala;
}

export function px(valor: number, escala: number): number {
  return Math.round(valor * escala);
}
