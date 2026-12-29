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

/** Empresa de Esculapio a la que pertenece un ticket y la sede donde queda. */
export type EmpresaParaCrear = {
  clave: string;
  sedeId: string;
  nombre: string;
  servidor: string | null;
  cod: string | null;
  /** Solo para mostrar: el código de la sede o de la empresa. */
  codigoEsculapio: string | null;
  porDefecto: boolean;
};

type SedeConNombre = { id: string; nombre: string; codigoEsculapio?: string | null; esExterna?: boolean | null };

/** La sede donde cae una empresa de Esculapio: la de su código o, si no, la que tiene su mismo nombre. */
export function sedeDeEmpresa(empresa: { cod: string; nombre: string }, sedes: SedeConNombre[]): string | null {
  const porCodigo = sedes.find((sede) => !sede.esExterna && sede.codigoEsculapio === empresa.cod);
  if (porCodigo) return porCodigo.id;
  const nombre = empresa.nombre.trim().toLowerCase();
  const porNombre = nombre
    ? sedes.find((sede) => !sede.esExterna && sede.nombre.trim().toLowerCase() === nombre)
    : null;
  return porNombre?.id ?? null;
}

/**
 * Empresas (con su código de Esculapio) para las que una persona puede abrir un ticket.
 * - Externa: ninguna (siempre la suya, sin elegir).
 * - Administrador del grupo: las empresas de Esculapio de cada sede del grupo (o la sede si no tiene ninguna).
 * - Técnico o solicitante: la empresa con la que entró más las que tiene asignadas; el técnico sin
 *   empresas asignadas ve las sedes del grupo.
 */
export function empresasParaCrear(
  persona: PersonaQueCrea,
  sedes: SedeConNombre[],
  asignadas: EmpresaAtencion[],
  deLaSesion: { servidor: string | null; cod: string; nombre: string } | null,
  disponibles: { servidor: string | null; cod: string; nombre: string }[] = [],
  catalogo: Catalogo = [],
): EmpresaParaCrear[] {
  if (persona.externa) return [];
  const comoSede = (sede: SedeConNombre): EmpresaParaCrear => ({
    clave: sede.id,
    sedeId: sede.id,
    nombre: sede.nombre,
    servidor: null,
    cod: null,
    codigoEsculapio: sede.codigoEsculapio ?? null,
    porDefecto: sede.id === persona.sedeId,
  });
  if (persona.rol === 'ADMINISTRADOR') {
    const delGrupo = sedes.filter((sede) => !sede.esExterna);
    const conocidas = new Map<string, { servidor: string | null; cod: string; nombre: string }>();
    const igual = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
    const sesion =
      deLaSesion && !deLaSesion.servidor
        ? { ...deLaSesion, servidor: catalogo.find((fila) => fila.cod === deLaSesion.cod)?.servidor ?? null }
        : deLaSesion;
    for (const empresa of [...(sesion ? [sesion] : []), ...disponibles, ...catalogo]) {
      const clave = `${empresa.servidor ?? ''}|${empresa.cod}`;
      const repetida = [...conocidas.values()].some((otra) => otra.cod === empresa.cod && igual(otra.nombre, empresa.nombre));
      if (!conocidas.has(clave) && !repetida) conocidas.set(clave, empresa);
    }
    // El mismo código puede ser otra empresa en otro servidor: solo entra si se llama igual que la sede.
    const sedeDelAdmin = (empresa: { servidor: string | null; cod: string; nombre: string }) => {
      const sedeId = sedeDeEmpresa(empresa, delGrupo);
      const sede = delGrupo.find((fila) => fila.id === sedeId);
      if (!sede) return null;
      const otroServidor = Boolean(sesion?.servidor && empresa.servidor && empresa.servidor !== sesion.servidor);
      if (otroServidor && !igual(empresa.nombre, sede.nombre)) return null;
      return sede.id;
    };
    const resultado: EmpresaParaCrear[] = [];
    for (const sede of delGrupo) {
      const suyas = [...conocidas.entries()].filter(([, empresa]) => sedeDelAdmin(empresa) === sede.id);
      if (suyas.length === 0) {
        resultado.push(comoSede(sede));
        continue;
      }
      suyas.sort(([, a], [, b]) => a.cod.localeCompare(b.cod));
      const preferida =
        suyas.find(([, e]) => sesion && e.cod === sesion.cod && (e.servidor ?? '') === (sesion.servidor ?? '')) ??
        suyas.find(([, e]) => e.cod === sede.codigoEsculapio) ??
        suyas[0]!;
      for (const [clave, empresa] of suyas) {
        resultado.push({
          clave,
          sedeId: sede.id,
          nombre: empresa.nombre,
          servidor: empresa.servidor,
          cod: empresa.cod,
          codigoEsculapio: empresa.cod,
          porDefecto: sede.id === persona.sedeId && clave === preferida[0],
        });
      }
    }
    return resultado;
  }
  const lista: EmpresaParaCrear[] = [];
  const agregar = (empresa: { servidor: string | null; cod: string; nombre: string }, porDefecto: boolean) => {
    const clave = `${empresa.servidor ?? ''}|${empresa.cod}`;
    if (lista.some((fila) => fila.clave === clave)) return;
    const sedeId = sedeDeEmpresa(empresa, sedes) ?? persona.sedeId;
    if (!sedeId) return;
    lista.push({
      clave,
      sedeId,
      nombre: empresa.nombre,
      servidor: empresa.servidor,
      cod: empresa.cod,
      codigoEsculapio: empresa.cod,
      porDefecto,
    });
  };
  if (deLaSesion) agregar(deLaSesion, true);
  // Las que la persona tiene en el servidor con el que entró, y después las que el administrador le asignó.
  for (const empresa of disponibles) agregar(empresa, false);
  for (const empresa of asignadas) agregar(empresa, false);
  if (lista.length === 0 && persona.rol === 'TECNICO') return sedes.filter((sede) => !sede.esExterna).map(comoSede);
  return lista;
}

/** Empresa que queda guardada en el ticket: la elegida si es válida; si no, la de la sesión. */
export function empresaDelTicket(
  permitidas: EmpresaParaCrear[],
  elegida: { servidor?: string; cod?: string; sedeId?: string } | undefined,
  deLaSesion: { servidor: string | null; cod: string; nombre: string } | null,
): { servidor: string | null; cod: string; nombre: string } | null {
  if (elegida?.cod) {
    const encontrada = permitidas.find(
      (fila) => fila.cod === elegida.cod && (fila.servidor ?? '') === (elegida.servidor ?? ''),
    );
    return encontrada ? { servidor: encontrada.servidor, cod: encontrada.cod!, nombre: encontrada.nombre } : null;
  }
  if (elegida?.sedeId) {
    // Se eligió una sede sin código: la empresa de la sesión solo sirve si es de esa sede.
    const deEsaSede = permitidas.filter((fila) => fila.sedeId === elegida.sedeId);
    if (deLaSesion && deEsaSede.some((fila) => fila.cod === deLaSesion.cod)) return deLaSesion;
    const propia = deEsaSede.find((fila) => fila.cod || fila.codigoEsculapio);
    if (!propia) return null;
    return { servidor: propia.servidor, cod: (propia.cod ?? propia.codigoEsculapio)!, nombre: propia.nombre };
  }
  return deLaSesion;
}
