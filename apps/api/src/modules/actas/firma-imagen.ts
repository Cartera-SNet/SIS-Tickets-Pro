import { PNG } from 'pngjs';

/** Tinta de la firma: casi negro, como el lápiz del lienzo. */
const TINTA = 17;
/** Imágenes más grandes que esto no se procesan (una firma dibujada es mucho más pequeña). */
const MAX_PIXELES = 4_000_000;

/**
 * Quita el fondo blanco de una firma dibujada y deja solo el trazo, con bordes suaves.
 * Así la firma se ve bien sobre cualquier color de la hoja o del PDF.
 * Se puede aplicar varias veces sin dañar la imagen. Si algo falla, devuelve la imagen original.
 */
export function quitarFondoBlanco(entrada: Buffer): Buffer {
  try {
    const png = PNG.sync.read(entrada);
    if (png.width * png.height > MAX_PIXELES) {
      return entrada;
    }
    const datos = png.data;
    for (let i = 0; i < datos.length; i += 4) {
      const alfaOriginal = datos[i + 3]!;
      if (alfaOriginal === 0) {
        continue;
      }
      const luz = 0.299 * datos[i]! + 0.587 * datos[i + 1]! + 0.114 * datos[i + 2]!;
      const cobertura = Math.min(1, Math.max(0, (255 - luz) / (255 - TINTA)));
      const alfa = cobertura < 0.03 ? 0 : Math.round(alfaOriginal * cobertura);
      datos[i] = TINTA;
      datos[i + 1] = TINTA;
      datos[i + 2] = TINTA;
      datos[i + 3] = alfa;
    }
    return PNG.sync.write(png);
  } catch {
    return entrada;
  }
}
