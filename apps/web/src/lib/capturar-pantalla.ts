/** Mostrar la pantalla: el navegador pide permiso y se toma UNA sola foto; no queda grabando. */
export function puedeCapturarPantalla(): boolean {
  return typeof navigator.mediaDevices?.getDisplayMedia === 'function';
}

export async function capturarPantalla(): Promise<string> {
  const flujo = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
  try {
    const video = document.createElement('video');
    video.muted = true;
    video.srcObject = flujo;
    await video.play();
    // Da tiempo a que se cierre la ventana de permiso antes de tomar la foto.
    await new Promise((listo) => window.setTimeout(listo, 400));
    const escala = Math.min(1, 1600 / Math.max(video.videoWidth, video.videoHeight));
    const lienzo = document.createElement('canvas');
    lienzo.width = Math.round(video.videoWidth * escala);
    lienzo.height = Math.round(video.videoHeight * escala);
    lienzo.getContext('2d')!.drawImage(video, 0, 0, lienzo.width, lienzo.height);
    return lienzo.toDataURL('image/jpeg', 0.8);
  } finally {
    flujo.getTracks().forEach((pista) => pista.stop());
  }
}
