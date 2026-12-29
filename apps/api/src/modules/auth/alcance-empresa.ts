/** Una sede que nunca existe: sirve para que quien no tiene empresa asignada no vea nada. */
export const SEDE_INEXISTENTE = '00000000-0000-4000-8000-000000000000';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function uuidValido(valor?: string | null): string | undefined {
  return valor && UUID.test(valor) ? valor : undefined;
}

/** Sede de Esculapio: el código solo no alcanza porque se repite entre servidores. */
export type EmpresaCod = { servidor: string; cod: string };

/**
 * A qué se limita una consulta: a una empresa del sistema (su id) o a las sedes de Esculapio de un administrador.
 * Los filtros para cada tabla están en `ambito.ts`.
 */
export type Ambito = string | { empresas: EmpresaCod[]; sedeId?: string };

/**
 * A qué se limita lo que ve una persona:
 * - de una empresa externa: siempre la suya (aunque pida otra); sin empresa, ninguna;
 * - administrador con `alcance`: solo sus sedes, y dentro de ellas la empresa que haya elegido;
 * - los demás del grupo: la que hayan elegido como «empresa activa» (si es válida); si no, sin límite (`undefined`).
 */
export function sedeDeAlcance(
  persona: { externa?: boolean | null; sedeId?: string | null; alcance?: EmpresaCod[] | null },
  elegida?: string | null,
): Ambito | undefined {
  if (persona.externa) return persona.sedeId || SEDE_INEXISTENTE;
  const sedeId = uuidValido(elegida);
  if (persona.alcance) return { empresas: persona.alcance, ...(sedeId ? { sedeId } : {}) };
  return sedeId;
}

const NINGUNA: EmpresaCod = { servidor: '(ninguna)', cod: '(ninguna)' };

/**
 * Lista para armar un filtro `OR`. Prisma puede ignorar un `OR` vacío y devolver TODO, así que quien no maneja
 * ninguna sede busca una que no existe. Todo filtro por lista de sedes debe pasar por aquí.
 */
export function paraFiltro(empresas: EmpresaCod[]): EmpresaCod[] {
  return empresas.length > 0 ? empresas.map(({ servidor, cod }) => ({ servidor, cod })) : [NINGUNA];
}

type PersonaConAsignadas = {
  rol: string;
  externa?: boolean | null;
  superAdmin?: boolean | null;
  servidoresAsignados?: { servidor: string }[];
  empresasAsignadas?: { servidor: string; empresaCod: string }[];
};

/**
 * Sedes que maneja un administrador del grupo; `null` = sin este límite (super administrador u otro rol).
 * - con empresas asignadas: esas;
 * - solo con servidores: todas las sedes de esos servidores;
 * - sin nada asignado: solo aquella con la que entró. Nunca todas.
 */
export function alcanceDeAdministrador(
  persona: PersonaConAsignadas,
  delIngreso: { servidor?: string | null; cod?: string | null } | null | undefined,
  catalogo: EmpresaCod[],
): EmpresaCod[] | null {
  if (persona.rol !== 'ADMINISTRADOR' || persona.externa || persona.superAdmin) return null;
  const empresas = (persona.empresasAsignadas ?? []).map((fila) => ({ servidor: fila.servidor, cod: fila.empresaCod }));
  if (empresas.length > 0) return empresas;
  const servidores = (persona.servidoresAsignados ?? []).map((fila) => fila.servidor);
  if (servidores.length > 0) {
    return catalogo
      .filter((fila) => servidores.includes(fila.servidor))
      .map((fila) => ({ servidor: fila.servidor, cod: fila.cod }));
  }
  return delIngreso?.servidor && delIngreso.cod ? [{ servidor: delIngreso.servidor, cod: delIngreso.cod }] : [];
}

/** La sede de Esculapio guardada en un ticket o un equipo; `null` si no tiene (empresas externas y casos viejos). */
export function empresaDe(
  fila: { empresaServidor?: string | null; empresaCod?: string | null } | null | undefined,
): EmpresaCod | null {
  return fila?.empresaServidor && fila.empresaCod ? { servidor: fila.empresaServidor, cod: fila.empresaCod } : null;
}

export function estaEnAlcance(
  alcance: EmpresaCod[] | null | undefined,
  empresa: { servidor?: string | null; cod?: string | null },
): boolean {
  return !alcance || alcance.some((fila) => fila.servidor === empresa.servidor && fila.cod === empresa.cod);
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
