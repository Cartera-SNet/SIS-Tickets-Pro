const ORDEN = { N1: 1, N2: 2, N3: 3 } as const;
export type Nivel = keyof typeof ORDEN;

export function validarEscalamiento(entrada: {
  nivelActual: Nivel;
  nivelDestino: Nivel;
  motivo?: string;
  acciones?: string;
  observacion?: string;
  responsableId: string;
  areaCompleta: boolean;
}): { ok: true; devolucion: false } | { ok: false; mensaje: string } {
  if (!entrada.responsableId.trim()) {
    return { ok: false, mensaje: 'Para escalar debes asignar un responsable.' };
  }
  const actual = ORDEN[entrada.nivelActual];
  const destino = ORDEN[entrada.nivelDestino];
  if (actual === destino) {
    return { ok: false, mensaje: 'El caso ya está en ese nivel.' };
  }
  if (destino < actual) {
    return { ok: false, mensaje: 'Solo se permite escalar a un nivel superior. La devolución ya no está disponible.' };
  }
  if (entrada.nivelActual === 'N2' && entrada.nivelDestino !== 'N3') {
    return { ok: false, mensaje: 'Desde N2 solo se puede escalar a N3.' };
  }
  if (destino > actual + 1 && !entrada.areaCompleta) {
    return { ok: false, mensaje: 'Solo se salta de N1 a N3 cuando el área completa está afectada.' };
  }
  if (entrada.nivelActual === 'N3') {
    return { ok: false, mensaje: 'N3 no tiene un nivel superior.' };
  }
  return { ok: true, devolucion: false };
}

export function agentePuedeCerrar(tieneEscalamientos: boolean): boolean {
  return !tieneEscalamientos;
}

/**
 * Al asignar un ticket, el técnico debe atender el nivel del caso (un ticket N2 solo va a un técnico N2).
 * Los casos solo se asignan a técnicos, nunca a administradores.
 */
export function validarAsignacionPorNivel(entrada: {
  nivelTicket: Nivel;
  rolResponsable: 'TECNICO' | 'ADMINISTRADOR';
  nivelesResponsable: Nivel[];
}): { ok: true } | { ok: false; mensaje: string } {
  if (entrada.rolResponsable === 'ADMINISTRADOR') {
    return { ok: false, mensaje: 'Los casos se asignan a un técnico, no a un administrador.' };
  }
  if (entrada.nivelesResponsable.length === 0) {
    return {
      ok: false,
      mensaje:
        'Ese técnico todavía no tiene niveles de atención (N1, N2 o N3). Pídele al administrador que se los asigne en Configuración → Usuarios, áreas y roles.',
    };
  }
  if (!entrada.nivelesResponsable.includes(entrada.nivelTicket)) {
    return {
      ok: false,
      mensaje: `Este ticket es de nivel ${entrada.nivelTicket} y ese técnico no atiende ese nivel. Elige un técnico de ${entrada.nivelTicket}.`,
    };
  }
  return { ok: true };
}
