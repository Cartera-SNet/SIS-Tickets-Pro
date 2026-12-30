/** Convierte una foto elegida por la persona a JPG, para enviarla como evidencia del fallo. */
export async function fotoComoJpeg(archivo: File): Promise<string> {
  if (!archivo.type.startsWith('image/')) {
    throw new Error('Elige una foto en JPG o PNG.');
  }
  const url = URL.createObjectURL(archivo);
  try {
    const imagen = await cargar(url);
    const escala = Math.min(1, 1600 / Math.max(imagen.naturalWidth, imagen.naturalHeight));
    const lienzo = document.createElement('canvas');
    lienzo.width = Math.max(1, Math.round(imagen.naturalWidth * escala));
    lienzo.height = Math.max(1, Math.round(imagen.naturalHeight * escala));
    lienzo.getContext('2d')!.drawImage(imagen, 0, 0, lienzo.width, lienzo.height);
    const foto = lienzo.toDataURL('image/jpeg', 0.8);
    if (foto.length > 4_000_000) {
      throw new Error('La foto es muy pesada. Elige una más liviana.');
    }
    return foto;
  } finally {
    URL.revokeObjectURL(url);
  }
}

function cargar(url: string): Promise<HTMLImageElement> {
  return new Promise((listo, fallo) => {
    const imagen = new Image();
    imagen.onload = () => listo(imagen);
    imagen.onerror = () => fallo(new Error('No pude leer la foto.'));
    imagen.src = url;
  });
}
