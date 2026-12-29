import type { Prisma } from '@prisma/client';
import { sedeDeAlcance, type EmpresaCod } from '../auth/alcance-empresa';
import { deActa } from '../auth/ambito';
import { ESTADOS_CERRADOS } from '../tickets/bandeja';

type Persona = {
  id: string;
  rol: string;
  externa?: boolean | null;
  sedeId?: string | null;
  alcance?: EmpresaCod[] | null;
};

/**
 * Qué actas puede ver una persona:
 * - solicitante: las de sus tickets o de los equipos a su cargo;
 * - personas de una empresa externa: solo las de su empresa;
 * - administrador del grupo: las de las sedes que maneja;
 * - los demás del grupo: todas, o las de la empresa activa si eligió una.
 */
export function dondeActas(persona: Persona, empresaElegida?: string): Record<string, unknown> {
  const condiciones: Record<string, unknown>[] = [];
  const ambito = sedeDeAlcance(persona, empresaElegida);
  if (ambito) condiciones.push(deActa(ambito));
  if (persona.rol === 'SOLICITANTE') {
    condiciones.push({
      OR: [{ ticket: { solicitanteId: persona.id } }, { orden: { equipo: { responsableId: persona.id } } }],
    });
  }
  return condiciones.length ? { AND: condiciones } : {};
}

const VISTAS_ACTA = {
  pendientes: (): Prisma.ActaWhereInput => ({ estado: 'PENDIENTE_DE_FIRMA' }),
  'por-firmar': (id: string): Prisma.ActaWhereInput => ({
    estado: 'PENDIENTE_DE_FIRMA',
    OR: [{ ticket: { responsableId: id } }, { orden: { tecnicoId: id } }],
    firmas: { none: { rol: 'TECNICO', resultado: 'FIRMO' } },
  }),
  /** Firmas rechazadas que siguen esperando una versión nueva. */
  rechazadas: (): Prisma.ActaWhereInput => ({
    estado: 'FIRMA_RECHAZADA',
    OR: [
      {
        ticket: {
          deletedAt: null,
          estado: { notIn: [...ESTADOS_CERRADOS] },
          actas: { none: { estado: { not: 'FIRMA_RECHAZADA' } } },
        },
      },
      {
        orden: {
          estado: { notIn: ['CERRADA_CON_ACTA', 'PENDIENTE_DE_FIRMA'] },
          actas: { none: { estado: { not: 'FIRMA_RECHAZADA' } } },
        },
      },
    ],
  }),
};

export type VistaActa = keyof typeof VISTAS_ACTA;

export function vistaActaValida(valor?: string): VistaActa | undefined {
  return valor && Object.hasOwn(VISTAS_ACTA, valor) ? (valor as VistaActa) : undefined;
}

export function dondeVistaActa(vista: VistaActa, usuarioId: string): Prisma.ActaWhereInput {
  return VISTAS_ACTA[vista](usuarioId);
}
