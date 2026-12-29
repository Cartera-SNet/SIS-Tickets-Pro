import type { Request } from 'express';
import { SEDE_INEXISTENTE, type EmpresaCod } from './alcance-empresa';
import { deTicket } from './ambito';

export const MAX_INTENTOS = 5;
export const VENTANA_MS = 10 * 60 * 1000;
export const BLOQUEO_MS = 15 * 60 * 1000;

export type EstadoIntentos = {
  intentos: number;
  primerIntento: number;
  bloqueadoHasta: number | null;
};

export function evaluarIntento(estado: EstadoIntentos | null, ahora: number): { permitido: boolean } {
  if (estado?.bloqueadoHasta && estado.bloqueadoHasta > ahora) {
    return { permitido: false };
  }
  return { permitido: true };
}

export function registrarFallo(
  estado: EstadoIntentos | null,
  ahora: number,
): { siguiente: EstadoIntentos; restantes: number } {
  const ventanaNueva = !estado || ahora - estado.primerIntento > VENTANA_MS;
  const intentos = ventanaNueva ? 1 : estado.intentos + 1;
  const primerIntento = ventanaNueva ? ahora : estado.primerIntento;
  const bloqueado = intentos >= MAX_INTENTOS;
  return {
    siguiente: {
      intentos,
      primerIntento,
      bloqueadoHasta: bloqueado ? ahora + BLOQUEO_MS : null,
    },
    restantes: Math.max(0, MAX_INTENTOS - intentos),
  };
}

export function mensajeCredenciales(restantes: number): string {
  return `Credenciales inválidas. ${restantes} intento(s) restantes.`;
}

export function empresaPermitida(
  empresas: { cod: string; servidor?: string }[],
  cod: string,
  servidor?: string,
): boolean {
  return empresas.some((empresa) => empresa.cod === cod && (!servidor || empresa.servidor === servidor));
}

/**
 * A qué servidores de Esculapio se prueba el usuario cuando la persona no elige servidor.
 * Si ya lo conocemos, solo a los suyos (su clave no viaja a servidores donde nunca ha entrado);
 * si es la primera vez que entra, a todos. Los administradores conocidos en varios servidores
 * se prueban en todos los suyos, así ven las empresas de cada uno.
 */
export function servidoresAProbar(todos: string[], conocidos: string[]): string[] {
  const propios = todos.filter((servidor) => conocidos.includes(servidor));
  return propios.length > 0 ? propios : todos;
}

export type EmpresaConServidor = { cod: string; nombre: string; sede: string; servidor: string };

/** Junta las empresas de cada servidor que aceptó la clave, marcando de cuál viene cada una. */
export function unirEmpresas(
  resultados: { servidor: string; empresas: { cod: string; nombre: string; sede: string }[] }[],
): EmpresaConServidor[] {
  return resultados.flatMap(({ servidor, empresas }) => empresas.map((empresa) => ({ ...empresa, servidor })));
}

export type RolAcceso = 'SOLICITANTE' | 'TECNICO' | 'ADMINISTRADOR';

export type Principal = {
  id: string;
  rol: RolAcceso;
  sedeId: string | null;
  niveles: string[];
  /** Persona de una empresa externa: solo ve lo de su empresa. */
  externa?: boolean;
  /** Sedes de Esculapio que maneja un administrador del grupo. Vacío o nulo = sin este límite. */
  alcance?: EmpresaCod[] | null;
  superAdmin?: boolean;
};

/** Quién hace la petición. Es el único lugar donde se arma, para que el límite por sedes no se pierda en el camino. */
export function principalDe(peticion: Request): Principal {
  const usuario = peticion.usuario!;
  return principalDeUsuario(usuario);
}

export function principalDeUsuario(usuario: {
  id: string;
  rol: string;
  sedeId: string | null;
  niveles: string[];
  externa?: boolean;
  alcance?: EmpresaCod[] | null;
  superAdmin?: boolean;
}): Principal {
  return {
    id: usuario.id,
    rol: usuario.rol as RolAcceso,
    sedeId: usuario.sedeId,
    niveles: usuario.niveles,
    externa: usuario.externa,
    alcance: usuario.alcance,
    superAdmin: usuario.superAdmin,
  };
}

export function dondeTickets(principal: Principal): Record<string, unknown> {
  if (principal.rol === 'ADMINISTRADOR') {
    // El administrador de una empresa externa solo ve los casos de su empresa.
    if (principal.externa) return { deletedAt: null, sedeId: principal.sedeId || SEDE_INEXISTENTE };
    // Los administradores del grupo, los de sus sedes; el super administrador, todos.
    if (principal.alcance) return { deletedAt: null, ...deTicket({ empresas: principal.alcance }) };
    return { deletedAt: null };
  }
  if (principal.rol === 'TECNICO') {
    // Solo los casos que se le asignaron y los que él mismo creó como solicitante.
    // Los casos sin asignar los reparte el administrador.
    return {
      deletedAt: null,
      // Va dentro de AND para que el «OR» de la búsqueda por texto no le quite el alcance.
      AND: [{ OR: [{ responsableId: principal.id }, { solicitanteId: principal.id }] }],
    };
  }
  return { deletedAt: null, solicitanteId: principal.id };
}

export function celularEstaPermitido(tipoPermite: boolean, areaPermite: boolean | null): boolean {
  if (areaPermite === false) {
    return false;
  }
  if (areaPermite === true) {
    return true;
  }
  return tipoPermite;
}

export function puedeUsarLaMesa(estado: string): boolean {
  return estado === 'APROBADO';
}

export function ipCliente(remote: string | undefined, forwarded: string | undefined, trusted: string | null): string {
  const origen = remote ?? 'desconocida';
  if (trusted && origen === trusted && forwarded) {
    const primera = forwarded.split(',')[0]?.trim();
    return primera || origen;
  }
  return origen;
}

export const POLITICA_REINTENTO = {
  retryLimit: 5,
  retryDelay: 30,
  retryBackoff: true,
} as const;

export function datosPreauthEsculapio<E extends { cod: string; nombre: string; sede: string }>(entrada: {
  usuario: string;
  servidor: string;
  empresas: E[];
}): { usuarioEsculapio: string; servidorEsculapio: string; empresas: E[] } {
  return {
    usuarioEsculapio: entrada.usuario,
    servidorEsculapio: entrada.servidor,
    empresas: entrada.empresas,
  };
}

/** Horas sin usar el programa después de las cuales se cierra la sesión (no aplica a administradores). */
export const HORAS_INACTIVIDAD = 24;
/** Cada cuánto se anota que la persona sigue usando el programa. */
export const ACTIVIDAD_CADA_MS = 5 * 60 * 1000;

export function sesionPorInactividad(rol: string, msSinUso: number): boolean {
  return rol !== 'ADMINISTRADOR' && msSinUso > HORAS_INACTIVIDAD * 60 * 60 * 1000;
}
