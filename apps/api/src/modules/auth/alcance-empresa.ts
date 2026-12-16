/** Una sede que nunca existe: sirve para que quien no tiene empresa asignada no vea nada. */
export const SEDE_INEXISTENTE = '00000000-0000-4000-8000-000000000000';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function uuidValido(valor?: string | null): string | undefined {
  return valor && UUID.test(valor) ? valor : undefined;
}

/**
 * La empresa (sede) a la que se limita lo que ve una persona:
 * - de una empresa externa: siempre la suya (aunque pida otra); sin empresa, ninguna;
 * - del grupo: la que haya elegido como «empresa activa» (si es válida); si no, sin límite (`undefined`).
 */
export function sedeDeAlcance(
  persona: { externa?: boolean | null; sedeId?: string | null },
  elegida?: string | null,
): string | undefined {
  if (persona.externa) return persona.sedeId || SEDE_INEXISTENTE;
  return uuidValido(elegida);
}
