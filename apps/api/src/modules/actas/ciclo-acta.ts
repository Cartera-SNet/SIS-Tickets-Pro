import type { Prisma } from '@prisma/client';
import { ESTADOS_EN_ATENCION } from '../tickets/bandeja';
import { ESTADOS_EN_VALIDACION, type EstadoTicket } from '../tickets/maquina-estados';
import { MAX_INTENTOS_CODIGO } from './firma-reglas';

/** Estados del ticket en los que su acta todavía se puede firmar. */
const ESTADOS_FIRMABLES: string[] = ['PENDIENTE_DE_FIRMA', 'VALIDACION', 'RESUELTO'];

export function esEquipoDeActas(rol: string): boolean {
  return rol === 'TECNICO' || rol === 'ADMINISTRADOR';
}

export function puedeGenerarActa(actor: { id: string; rol: string }, responsableId: string | null): boolean {
  return actor.rol === 'ADMINISTRADOR' || (actor.rol === 'TECNICO' && actor.id === responsableId);
}

/** El acta se genera al terminar la atención: desde un caso en curso o ya en validación. */
export function momentoDeActa(estado: string): boolean {
  return (
    (ESTADOS_EN_ATENCION as readonly string[]).includes(estado) ||
    ESTADOS_EN_VALIDACION.has(estado as EstadoTicket) ||
    estado === 'FIRMA_RECHAZADA'
  );
}

export function motivoSinVersion(previa: { estado: string } | null | undefined, nuevaVersion?: boolean): string | null {
  if (!previa) return null;
  if (previa.estado === 'PENDIENTE_DE_FIRMA') return 'Ya hay un acta pendiente de firma.';
  if (previa.estado === 'CERRADO_CON_ACTA') return 'Ya hay un acta firmada.';
  if (!nuevaVersion) return 'Ya hay un acta anterior. Crea una versión nueva.';
  return null;
}

export function motivoSinActa(entrada: {
  estado: string;
  responsableId: string | null;
  previa?: { estado: string } | null;
  nuevaVersion?: boolean;
}): string | null {
  const version = motivoSinVersion(entrada.previa, entrada.nuevaVersion);
  if (version) return version;
  if (!momentoDeActa(entrada.estado)) return 'El acta se genera al terminar la atención del caso.';
  if (!entrada.responsableId) return 'Primero asigna un técnico al caso.';
  return null;
}

/** Un acta admite firma solo mientras está pendiente y su ticket sigue esperando esa firma. */
export function actaAdmiteFirma(acta: {
  estado: string;
  ticket?: { estado: string; deletedAt?: Date | null } | null;
}): boolean {
  if (acta.estado !== 'PENDIENTE_DE_FIRMA') return false;
  if (!acta.ticket) return true;
  return !acta.ticket.deletedAt && ESTADOS_FIRMABLES.includes(acta.ticket.estado);
}

/** Cuando el acta termina, sus enlaces y códigos de firma dejan de servir. */
export async function invalidarFirmas(
  prisma: Pick<Prisma.TransactionClient, 'tokenFirma' | 'codigoFirma'>,
  actaId: string,
): Promise<void> {
  await prisma.tokenFirma.updateMany({ where: { actaId, usado: false }, data: { usado: true } });
  await prisma.codigoFirma.updateMany({ where: { actaId }, data: { intentos: MAX_INTENTOS_CODIGO } });
}
