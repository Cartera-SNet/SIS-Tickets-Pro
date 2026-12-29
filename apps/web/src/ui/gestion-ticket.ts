/** Estados en los que el equipo trabaja el caso (igual que `ESTADOS_EN_ATENCION` en la API). */
const EN_ATENCION = new Set([
  'NUEVO',
  'EN_ATENCION_N1',
  'ESCALADO',
  'ASIGNADO',
  'EN_SITIO',
  'EN_PROCESO',
  'ESPERANDO_USUARIO',
  'ESPERANDO_REPUESTO',
  'REABIERTO',
]);
const CERRADOS = new Set(['CERRADO', 'CERRADO_CON_ACTA', 'CERRADO_SIN_FIRMA', 'CANCELADO', 'DESCARTADO']);

export const estaEnAtencion = (estado: string) => EN_ATENCION.has(estado);
export const estaCerrado = (estado: string) => CERRADOS.has(estado);

export type Gestion = 'EN_PROCESO' | 'VALIDACION';

/** Pasos de estado para dejar el caso en atención o en validación. Vacío = no se puede. */
export function pasosDeGestion(estado: string, gestion: Gestion): string[] {
  if (estado === 'FIRMA_RECHAZADA') return gestion === 'EN_PROCESO' ? ['EN_SITIO'] : ['EN_SITIO', 'VALIDACION'];
  if (!EN_ATENCION.has(estado)) return [];
  const previos: Record<string, string[]> = {
    NUEVO: ['EN_ATENCION_N1'],
    ESCALADO: ['ASIGNADO', 'EN_PROCESO'],
    ASIGNADO: ['EN_PROCESO'],
    REABIERTO: ['EN_PROCESO'],
    ESPERANDO_USUARIO: ['EN_PROCESO'],
    ESPERANDO_REPUESTO: ['EN_PROCESO'],
  };
  const camino = previos[estado] ?? [];
  if (gestion === 'VALIDACION') return [...camino, 'VALIDACION'];
  // En sitio ya es atención, pero se puede pasar a «en proceso».
  return estado === 'EN_SITIO' ? ['EN_PROCESO'] : camino;
}

export function gestionesPosibles(estado: string): Gestion[] {
  return (['EN_PROCESO', 'VALIDACION'] as Gestion[]).filter((gestion) => pasosDeGestion(estado, gestion).length > 0);
}

export type ActaDelTicket = {
  id: string;
  numero: string;
  version: number;
  estado: string;
  motivoRechazo?: string | null;
  trabajo?: { diagnostico?: string; actividades?: string; repuestos?: string; estadoFinal?: string } | null;
};

/** Qué puede hacer la persona con el acta del caso (misma regla que `ciclo-acta.ts` en la API). */
export function accionDeActa(
  sesion: { id: string; rol: string } | null | undefined,
  ticket: { estado: string; nivel: string; responsable?: { id?: string } | null; acta?: ActaDelTicket | null },
): 'generar' | 'nueva-version' | null {
  const responsableId = ticket.responsable?.id;
  if (!sesion || ticket.nivel === 'N1' || !responsableId) return null;
  const autorizado = sesion.rol === 'ADMINISTRADOR' || (sesion.rol === 'TECNICO' && sesion.id === responsableId);
  const momento =
    EN_ATENCION.has(ticket.estado) || ['VALIDACION', 'RESUELTO', 'FIRMA_RECHAZADA'].includes(ticket.estado);
  if (!autorizado || !momento) return null;
  if (!ticket.acta) return 'generar';
  return ticket.acta.estado === 'FIRMA_RECHAZADA' || ticket.acta.estado === 'CERRADO_SIN_FIRMA' ? 'nueva-version' : null;
}

type Tecnico = { id: string; niveles: string[]; externa?: boolean; sedeId?: string | null };

/** Técnicos que la API acepta: atienden ese nivel y, si son externos, son de la empresa del ticket. */
export function tecnicosValidos<T extends Tecnico>(tecnicos: T[], nivel: string, sedeId?: string | null): T[] {
  return tecnicos.filter(
    (tecnico) => tecnico.niveles.includes(nivel) && (!tecnico.externa || tecnico.sedeId === (sedeId ?? null)),
  );
}
