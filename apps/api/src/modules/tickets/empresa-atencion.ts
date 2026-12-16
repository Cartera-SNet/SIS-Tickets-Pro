/** Empresa de Esculapio (servidor + código) para la que un técnico atiende un ticket. */
export type EmpresaAtencion = { servidor: string; cod: string; nombre: string };

type Catalogo = { servidor: string; cod: string; nombre: string }[];

type Persona = {
  externa?: boolean | null;
  servidoresAsignados?: { servidor: string }[];
  empresasAsignadas?: { servidor: string; empresaCod: string }[];
};

/**
 * Empresas entre las que se puede elegir al asignarle un ticket a un técnico:
 * las que tiene asignadas; si solo tiene servidores, todas las empresas de esos servidores;
 * si no tiene nada asignado («Todas») o es de una empresa externa, no hay nada que elegir.
 */
export function empresasDeAtencion(persona: Persona, catalogo: Catalogo): EmpresaAtencion[] {
  if (persona.externa) return [];
  const explicitas = persona.empresasAsignadas ?? [];
  if (explicitas.length > 0) {
    return explicitas.map((fila) => {
      const conocida = catalogo.find((item) => item.servidor === fila.servidor && item.cod === fila.empresaCod);
      return { servidor: fila.servidor, cod: fila.empresaCod, nombre: conocida?.nombre ?? fila.empresaCod };
    });
  }
  const servidores = new Set((persona.servidoresAsignados ?? []).map((fila) => fila.servidor));
  if (servidores.size === 0) return [];
  return catalogo.filter((item) => servidores.has(item.servidor));
}

/** Texto para mostrar: «C30 - Fundacion Campbell». */
export function etiquetaEmpresa(empresa: { cod: string; nombre: string }): string {
  return empresa.nombre && empresa.nombre !== empresa.cod ? `${empresa.cod} - ${empresa.nombre}` : empresa.cod;
}

export type EleccionEmpresa = { ok: true; empresa: EmpresaAtencion | null } | { ok: false; mensaje: string };

/**
 * Qué empresa queda en el ticket al asignarlo.
 * - Sin opciones: no se guarda empresa.
 * - Con elección: debe ser una de las del técnico.
 * - Sin elección: la única que tiene, o la empresa del propio ticket si el técnico la atiende; si no, hay que elegir.
 */
export function elegirEmpresa(
  opciones: EmpresaAtencion[],
  elegida: { servidor: string; cod: string } | undefined,
  codigoDelTicket: string | null | undefined,
): EleccionEmpresa {
  if (opciones.length === 0) return { ok: true, empresa: null };
  if (elegida) {
    const encontrada = opciones.find((item) => item.servidor === elegida.servidor && item.cod === elegida.cod);
    return encontrada
      ? { ok: true, empresa: encontrada }
      : { ok: false, mensaje: 'Ese técnico no atiende esa empresa.' };
  }
  if (opciones.length === 1) return { ok: true, empresa: opciones[0]! };
  const delTicket = codigoDelTicket ? opciones.filter((item) => item.cod === codigoDelTicket) : [];
  if (delTicket.length === 1) return { ok: true, empresa: delTicket[0]! };
  return { ok: false, mensaje: 'Elige la empresa de este ticket.' };
}

type PersonaQueCrea = { rol: string; externa?: boolean | null; sedeId?: string | null };
type SedeCrear = { id: string; codigoEsculapio?: string | null; esExterna?: boolean | null };

/**
 * Empresas (sedes) para las que una persona puede abrir un ticket:
 * - de una empresa externa: solo la suya;
 * - administradores y técnicos del grupo: todas las del grupo (abren casos por otras personas);
 * - solicitantes: la suya y las que tenga asignadas en Esculapio.
 */
export function sedesParaCrear(persona: PersonaQueCrea, sedes: SedeCrear[], codigosAsignados: string[]): string[] {
  const propia = persona.sedeId ?? null;
  if (persona.externa) return propia ? [propia] : [];
  if (persona.rol === 'ADMINISTRADOR' || persona.rol === 'TECNICO') {
    const ids = sedes.filter((sede) => !sede.esExterna).map((sede) => sede.id);
    return propia && !ids.includes(propia) ? [propia, ...ids] : ids;
  }
  const ids = sedes
    .filter((sede) => sede.codigoEsculapio && codigosAsignados.includes(sede.codigoEsculapio))
    .map((sede) => sede.id);
  if (propia && !ids.includes(propia)) ids.unshift(propia);
  return ids;
}
