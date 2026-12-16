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

const CODIGO = /^[A-Za-z0-9_.-]{1,60}$/;

export function codigoValido(valor?: string | null): string | undefined {
  return valor && CODIGO.test(valor) ? valor : undefined;
}

/**
 * Tickets de una empresa de Esculapio (p. ej. C30 o CCSO). Los tickets viejos, que no guardaron empresa,
 * salen en todas las empresas de su sede.
 */
export function dondeEmpresaCod(cod?: string | null): { OR: { empresaCod: string | null }[] } | undefined {
  const codigo = codigoValido(cod);
  return codigo ? { OR: [{ empresaCod: codigo }, { empresaCod: null }] } : undefined;
}
