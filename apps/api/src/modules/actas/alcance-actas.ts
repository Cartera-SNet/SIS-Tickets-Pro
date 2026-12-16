import { sedeDeAlcance } from '../auth/alcance-empresa';

type Persona = { id: string; rol: string; externa?: boolean | null; sedeId?: string | null };

/**
 * Qué actas puede ver una persona:
 * - solicitante: las de sus tickets o de los equipos a su cargo;
 * - personas de una empresa externa: solo las de su empresa;
 * - del grupo: todas, o las de la empresa activa si eligió una.
 */
export function dondeActas(persona: Persona, empresaElegida?: string): Record<string, unknown> {
  const condiciones: Record<string, unknown>[] = [];
  const sede = sedeDeAlcance(persona, empresaElegida);
  if (sede) {
    condiciones.push({ OR: [{ ticket: { sedeId: sede } }, { orden: { equipo: { sedeId: sede } } }] });
  }
  if (persona.rol === 'SOLICITANTE') {
    condiciones.push({
      OR: [{ ticket: { solicitanteId: persona.id } }, { orden: { equipo: { responsableId: persona.id } } }],
    });
  }
  return condiciones.length ? { AND: condiciones } : {};
}
