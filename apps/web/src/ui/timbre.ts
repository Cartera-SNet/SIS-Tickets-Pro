/** Timbre corto de notificación (Web Audio, sin archivo externo). */
export function tocarTimbreNotificacion(): void {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) {
      return;
    }
    const ctx = new AudioCtx();
    const ahora = ctx.currentTime;
    const ganar = ctx.createGain();
    ganar.connect(ctx.destination);
    ganar.gain.setValueAtTime(0.0001, ahora);
    ganar.gain.exponentialRampToValueAtTime(0.22, ahora + 0.02);
    ganar.gain.exponentialRampToValueAtTime(0.0001, ahora + 0.45);

    const tono = (freq: number, inicio: number, duracion: number) => {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, ahora + inicio);
      osc.connect(ganar);
      osc.start(ahora + inicio);
      osc.stop(ahora + inicio + duracion);
    };
    tono(880, 0, 0.14);
    tono(1174.7, 0.14, 0.2);

    window.setTimeout(() => {
      void ctx.close();
    }, 700);
  } catch {
    // Sin audio disponible (autoplay bloqueado, etc.): se ignora.
  }
}
