import type { Prisma } from '@prisma/client';
import { SEDE_INEXISTENTE } from '../auth/alcance-empresa';
import { dePersona } from '../auth/ambito';
import { dondeTickets, type Principal } from '../auth/reglas-acceso';

/**
 * Qué conversaciones de IA puede ver una persona:
 * - super administrador: todas;
 * - administrador del grupo: las de sus sedes;
 * - administrador de una empresa externa: las de su empresa;
 * - técnico: las suyas y las de los tickets que puede ver;
 * - solicitante: las suyas.
 * Si la conversación tiene ticket, ese ticket también debe estar a su alcance.
 */
export function dondeConversaciones(persona: Principal): Prisma.ConversacionIaWhereInput {
  const ticketVisible = dondeTickets(persona) as Prisma.TicketWhereInput;
  const conTicket = { ticket: ticketVisible };
  const sinTicket = { ticketId: null };

  if (persona.rol === 'ADMINISTRADOR') {
    if (persona.alcance && !persona.externa) {
      return { OR: [{ ...sinTicket, usuario: dePersona(persona.alcance) }, conTicket] };
    }
    if (!persona.externa) return { OR: [sinTicket, conTicket] };
    const sedeId = persona.sedeId || SEDE_INEXISTENTE;
    return { OR: [{ ...sinTicket, usuario: { externa: true, sedeId } }, conTicket] };
  }
  if (persona.rol === 'TECNICO') {
    return { OR: [{ ...sinTicket, usuarioId: persona.id }, conTicket] };
  }
  return { usuarioId: persona.id, OR: [sinTicket, conTicket] };
}
