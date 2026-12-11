import { sonidoActivo } from './sonido';

type ContextoAudio = AudioContext;

let contexto: ContextoAudio | null = null;
let desbloqueo = false;

function crearContexto(): ContextoAudio | null {
  try {
    const Audio = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    return Audio ? new Audio() : null;
  } catch {
    return null;
  }
}

/**
 * Los navegadores no dejan sonar nada hasta que la persona toca la página una vez.
 * Se prepara el audio en el primer clic o tecla para que el timbre ya pueda sonar después.
 */
export function prepararTimbre(): void {
  if (desbloqueo || typeof window === 'undefined') {
    return;
  }
  desbloqueo = true;
  const despertar = () => {
    contexto ??= crearContexto();
    void contexto?.resume().catch(() => undefined);
  };
  window.addEventListener('pointerdown', despertar, { once: true });
  window.addEventListener('keydown', despertar, { once: true });
}

/** Timbre corto de notificación (Web Audio, sin archivo externo). Respeta el botón de silenciar. */
export function tocarTimbreNotificacion(forzar = false): void {
  if (!forzar && !sonidoActivo()) {
    return;
  }
  try {
    contexto ??= crearContexto();
    const ctx = contexto;
    if (!ctx) {
      return;
    }
    void ctx.resume().catch(() => undefined);
    const ahora = ctx.currentTime;
    const ganar = ctx.createGain();
    ganar.connect(ctx.destination);
    ganar.gain.setValueAtTime(0.0001, ahora);
    ganar.gain.exponentialRampToValueAtTime(0.25, ahora + 0.02);
    ganar.gain.exponentialRampToValueAtTime(0.0001, ahora + 0.6);

    const tono = (freq: number, inicio: number, duracion: number) => {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, ahora + inicio);
      osc.connect(ganar);
      osc.start(ahora + inicio);
      osc.stop(ahora + inicio + duracion);
    };
    tono(880, 0, 0.16);
    tono(1174.7, 0.16, 0.2);
    tono(1568, 0.34, 0.24);
  } catch {
    // Sin audio disponible (bloqueado por el navegador, etc.): se ignora.
  }
}
