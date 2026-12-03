const AGENTE_URL = 'http://127.0.0.1:17345/equipo';

export type EquipoLocal = { nombre: string; serial: string };

/** Intenta leer nombre y serial desde el agente local de Windows (PowerShell). */
export async function capturarEquipoLocal(timeoutMs = 1800): Promise<EquipoLocal | null> {
  const controlador = new AbortController();
  const temporizador = window.setTimeout(() => controlador.abort(), timeoutMs);
  try {
    const respuesta = await fetch(AGENTE_URL, {
      method: 'GET',
      signal: controlador.signal,
      cache: 'no-store',
      mode: 'cors',
    });
    if (!respuesta.ok) {
      return null;
    }
    const cuerpo = (await respuesta.json()) as { nombre?: string; serial?: string; computerName?: string };
    const nombre = String(cuerpo.nombre ?? cuerpo.computerName ?? '').trim();
    const serial = String(cuerpo.serial ?? '').trim();
    if (!nombre && !serial) {
      return null;
    }
    return { nombre, serial };
  } catch {
    return null;
  } finally {
    window.clearTimeout(temporizador);
  }
}
