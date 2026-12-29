import { empresaAsignada, tieneLimites } from '../auth/accesos-esculapio';
import { estaEnAlcance, type EmpresaCod } from '../auth/alcance-empresa';
import { normalizar } from '../inventario/coincidencias';

/** Empresa de Esculapio (servidor + código) para la que un técnico atiende un ticket. */
export type EmpresaAtencion = { servidor: string; cod: string; nombre: string };

/** Empresas conocidas de Esculapio. `sedeId` dice a qué empresa del sistema pertenece y `oficial`, si está en la lista oficial. */
type FilaCatalogo = {
  servidor: string;
  cod: string;
  nombre: string;
  sede?: string | null;
  sedeId?: string | null;
  oficial?: boolean;
};
type Catalogo = FilaCatalogo[];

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
  return catalogo
    .filter((item) => servidores.has(item.servidor))
    .map((item) => ({ servidor: item.servidor, cod: item.cod, nombre: item.nombre }));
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
 *   La del ticket se busca por servidor y código: el mismo código puede ser otra empresa en otro servidor.
 */
export function elegirEmpresa(
  opciones: EmpresaAtencion[],
  elegida: { servidor: string; cod: string } | undefined,
  codigoDelTicket: string | null | undefined,
  servidorDelTicket?: string | null,
): EleccionEmpresa {
  if (opciones.length === 0) return { ok: true, empresa: null };
  if (elegida) {
    const encontrada = opciones.find((item) => item.servidor === elegida.servidor && item.cod === elegida.cod);
    return encontrada
      ? { ok: true, empresa: encontrada }
      : { ok: false, mensaje: 'Ese técnico no atiende esa empresa.' };
  }
  if (opciones.length === 1) return { ok: true, empresa: opciones[0]! };
  const delTicket = codigoDelTicket
    ? opciones.filter(
        (item) => item.cod === codigoDelTicket && (!servidorDelTicket || item.servidor === servidorDelTicket),
      )
    : [];
  if (delTicket.length === 1) return { ok: true, empresa: delTicket[0]! };
  return { ok: false, mensaje: 'Elige la empresa de este ticket.' };
}

type PersonaQueCrea = {
  rol: string;
  externa?: boolean | null;
  sedeId?: string | null;
  /** Sedes que maneja un administrador que no es super (nulo = todas). */
  alcance?: EmpresaCod[] | null;
} & Persona;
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
  /** Sede o nombre comercial (p. ej. MALAMBO), para distinguir empresas que se llaman igual. */
  sedeComercial?: string | null;
  porDefecto: boolean;
};

type SedeConNombre = { id: string; nombre: string; codigoEsculapio?: string | null; esExterna?: boolean | null };

/**
 * La empresa del sistema (sede) a la que pertenece una empresa de Esculapio:
 * 1. la que tiene enlazada en el catálogo (servidor + código);
 * 2. la que se llama igual, sin importar tildes ni mayúsculas;
 * 3. por código, solo si no se conoce su nombre: «CM» es una empresa distinta en cada servidor.
 */
export function sedeDeEmpresa(
  empresa: { cod: string; nombre: string; sedeId?: string | null },
  sedes: SedeConNombre[],
): string | null {
  const delGrupo = sedes.filter((sede) => !sede.esExterna);
  if (empresa.sedeId && delGrupo.some((sede) => sede.id === empresa.sedeId)) return empresa.sedeId;
  const nombre = normalizar(empresa.nombre);
  if (nombre && nombre !== normalizar(empresa.cod)) {
    return delGrupo.find((sede) => normalizar(sede.nombre) === nombre)?.id ?? null;
  }
  const porCodigo = delGrupo.filter((sede) => sede.codigoEsculapio === empresa.cod);
  return porCodigo.length === 1 ? porCodigo[0]!.id : null;
}

/**
 * Empresas (con su código de Esculapio) para las que una persona puede abrir un ticket.
 * - Externa: ninguna (siempre la suya, sin elegir).
 * - Super administrador: todas las de la lista oficial (o todas las conocidas si aún no hay lista), más las empresas
 *   del grupo que no están en Esculapio.
 * - Administrador del grupo: solo las sedes que maneja.
 * - Técnico o solicitante: la empresa con la que entró más las que tiene en su servidor o asignadas, si están en la
 *   lista oficial. Si el administrador le asignó servidores o empresas, solo esas (aunque su sesión sea anterior).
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
  const delGrupo = sedes.filter((sede) => !sede.esExterna);
  const hayLista = catalogo.some((fila) => fila.oficial);
  const enCatalogo = (empresa: { servidor: string | null; cod: string }) =>
    catalogo.find((fila) => fila.servidor === empresa.servidor && fila.cod === empresa.cod);
  const permitida = (empresa: { servidor: string | null; cod: string }) =>
    !hayLista || Boolean(enCatalogo(empresa)?.oficial);
  const comoEmpresa = (
    empresa: { servidor: string | null; cod: string; nombre: string },
    sedeId: string,
    porDefecto: boolean,
  ): EmpresaParaCrear => ({
    clave: `${empresa.servidor ?? ''}|${empresa.cod}`,
    sedeId,
    nombre: enCatalogo(empresa)?.nombre || empresa.nombre,
    servidor: empresa.servidor,
    cod: empresa.cod,
    codigoEsculapio: empresa.cod,
    sedeComercial: enCatalogo(empresa)?.sede ?? null,
    porDefecto,
  });
  const sedeDe = (empresa: { servidor: string | null; cod: string; nombre: string }) =>
    sedeDeEmpresa({ ...empresa, sedeId: enCatalogo(empresa)?.sedeId }, delGrupo);

  if (persona.rol === 'ADMINISTRADOR') {
    const conocidas = new Map<string, { servidor: string | null; cod: string; nombre: string }>();
    const sesion =
      deLaSesion && !deLaSesion.servidor
        ? { ...deLaSesion, servidor: catalogo.find((fila) => fila.cod === deLaSesion.cod)?.servidor ?? null }
        : deLaSesion;
    for (const empresa of [...(sesion ? [sesion] : []), ...disponibles, ...catalogo]) {
      const clave = `${empresa.servidor ?? ''}|${empresa.cod}`;
      const repetida = [...conocidas.values()].some(
        (otra) => otra.cod === empresa.cod && normalizar(otra.nombre) === normalizar(empresa.nombre),
      );
      const suya = persona.alcance
        ? Boolean(empresa.servidor) && estaEnAlcance(persona.alcance, empresa)
        : permitida(empresa);
      if (suya && !conocidas.has(clave) && !repetida) conocidas.set(clave, empresa);
    }
    const resultado: EmpresaParaCrear[] = [];
    for (const sede of delGrupo) {
      const suyas = [...conocidas.values()].filter((empresa) => sedeDe(empresa) === sede.id);
      if (suyas.length === 0) {
        // Con lista oficial, una empresa de Esculapio que no está en ella no se ofrece.
        if (!persona.alcance && (!hayLista || !sede.codigoEsculapio)) resultado.push(comoSede(sede));
        continue;
      }
      suyas.sort((a, b) => a.cod.localeCompare(b.cod) || (a.servidor ?? '').localeCompare(b.servidor ?? ''));
      const preferida =
        suyas.find((e) => sesion && e.cod === sesion.cod && (e.servidor ?? '') === (sesion.servidor ?? '')) ??
        suyas.find((e) => e.cod === sede.codigoEsculapio) ??
        suyas[0]!;
      for (const empresa of suyas) {
        resultado.push(comoEmpresa(empresa, sede.id, sede.id === persona.sedeId && empresa === preferida));
      }
    }
    return resultado;
  }
  const asignaciones = {
    servidores: (persona.servidoresAsignados ?? []).map((fila) => fila.servidor),
    empresas: (persona.empresasAsignadas ?? []).map((fila) => ({ servidor: fila.servidor, cod: fila.empresaCod })),
  };
  const asignada = (empresa: { servidor: string | null; cod: string }) =>
    !tieneLimites(asignaciones) || empresaAsignada({ servidor: empresa.servidor ?? '', cod: empresa.cod }, asignaciones);
  const lista: EmpresaParaCrear[] = [];
  const agregar = (empresa: { servidor: string | null; cod: string; nombre: string }, porDefecto: boolean) => {
    const clave = `${empresa.servidor ?? ''}|${empresa.cod}`;
    if (lista.some((fila) => fila.clave === clave)) return;
    // La de la sesión siempre está (con ella entró); sin empresa propia en el sistema, queda en la de la persona.
    const sedeId = sedeDe(empresa) ?? (porDefecto ? persona.sedeId : null);
    if (!sedeId) return;
    lista.push(comoEmpresa(empresa, sedeId, porDefecto));
  };
  if (deLaSesion && asignada(deLaSesion)) agregar(deLaSesion, true);
  // Las que la persona tiene en el servidor con el que entró, y después las que el administrador le asignó.
  for (const empresa of [...disponibles, ...asignadas]) {
    if (permitida(empresa) && asignada(empresa)) agregar(empresa, false);
  }
  // Sin lista oficial (instalación nueva), el técnico sin empresas ve las sedes; con lista, solo las suyas.
  if (lista.length === 0 && persona.rol === 'TECNICO' && !hayLista) return delGrupo.map(comoSede);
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
  // Con una sola empresa no se pregunta: si no es la de la sesión (le cambiaron las asignadas), vale la permitida.
  const deSesionVale =
    deLaSesion &&
    permitidas.some((fila) => fila.cod === deLaSesion.cod && (!deLaSesion.servidor || fila.servidor === deLaSesion.servidor));
  const unica = permitidas.length === 1 ? permitidas[0]! : null;
  if (!deSesionVale && unica?.cod) return { servidor: unica.servidor, cod: unica.cod, nombre: unica.nombre };
  return deLaSesion;
}
