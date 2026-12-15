/**
 * Servidores y empresas de Esculapio a los que puede entrar cada persona.
 *
 * - Sin nada asignado: puede entrar a todos los servidores y a todas las empresas (hasta que un
 *   administrador lo defina).
 * - Con servidores asignados: solo esos servidores, y todas las empresas de ellos.
 * - Con empresas asignadas: solo esas empresas (y solo los servidores donde tiene alguna).
 * - Los administradores y las personas de empresas externas no usan esta regla.
 */
export type Asignaciones = {
  servidores: string[];
  empresas: { servidor: string; cod: string }[];
};

export type EmpresaDeServidor = { cod: string; servidor: string };

/** Verdadero si el administrador ya le definió algo. */
export function tieneLimites(asignaciones: Asignaciones | null): asignaciones is Asignaciones {
  return Boolean(asignaciones && (asignaciones.servidores.length > 0 || asignaciones.empresas.length > 0));
}

function servidoresPermitidos(asignaciones: Asignaciones): Set<string> {
  const lista = asignaciones.servidores.length > 0 ? asignaciones.servidores : [];
  const conEmpresa = asignaciones.empresas.map((empresa) => empresa.servidor);
  // Con empresas elegidas, el servidor solo vale si tiene alguna de ellas.
  if (asignaciones.empresas.length > 0) {
    return new Set(lista.length > 0 ? lista.filter((servidor) => conEmpresa.includes(servidor)) : conEmpresa);
  }
  return new Set(lista);
}

export function servidorPermitido(servidor: string, asignaciones: Asignaciones | null): boolean {
  if (!tieneLimites(asignaciones)) return true;
  return servidoresPermitidos(asignaciones).has(servidor);
}

export function filtrarServidores<T extends string>(servidores: T[], asignaciones: Asignaciones | null): T[] {
  return servidores.filter((servidor) => servidorPermitido(servidor, asignaciones));
}

export function empresaAsignada(empresa: EmpresaDeServidor, asignaciones: Asignaciones | null): boolean {
  if (!tieneLimites(asignaciones)) return true;
  if (!servidorPermitido(empresa.servidor, asignaciones)) return false;
  if (asignaciones.empresas.length === 0) return true;
  return asignaciones.empresas.some((fila) => fila.servidor === empresa.servidor && fila.cod === empresa.cod);
}

export function filtrarEmpresas<T extends EmpresaDeServidor>(empresas: T[], asignaciones: Asignaciones | null): T[] {
  return empresas.filter((empresa) => empresaAsignada(empresa, asignaciones));
}

export const MENSAJES_ACCESO = {
  servidor: 'Tu usuario no tiene acceso a ese servidor. Habla con el administrador.',
  sinEmpresas: 'Tu usuario no tiene empresas asignadas. Habla con el administrador.',
} as const;
