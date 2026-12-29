import { uuidValido } from '../auth/alcance-empresa';

export type PersonaAviso = { rol?: string | null; externa?: boolean | null };

/** Prefijos de clave cuyo segundo dato es el id de un ticket. */
const DE_TICKET = new Set([
  'ticket_creado',
  'resuelto',
  'por_vencer',
  'sin_asignar_largo',
  'solicitud_asignada',
  'nivel',
  'asignado',
  'tecnico',
  'descartado',
  'informacion_usuario',
  'cancelado',
]);

const DE_ACTA = /^(acta_pendiente|acta_cerrada|firma_rechazada|recordatorio_firma_\w+)$/;

const esEquipo = (persona: PersonaAviso) => persona.rol === 'TECNICO' || persona.rol === 'ADMINISTRADOR';

/** A dónde lleva un aviso según su clave y quién lo recibe. */
export function enlacePorClave(clave: string, persona: PersonaAviso = {}, ticketId?: string | null): string | null {
  const [tipo = '', dato] = clave.split(':');
  const id = uuidValido(dato);
  if (tipo === 'msg' && id) return `/tickets/${id}?tab=hilo`;
  if (DE_TICKET.has(tipo) && id) return `/tickets/${id}`;
  if (DE_ACTA.test(tipo) && id) {
    if (esEquipo(persona)) return `/actas/${id}`;
    return ticketId ? `/tickets/${ticketId}` : null;
  }
  if (tipo === 'usuario_nuevo') return persona.externa ? '/mi-empresa' : '/configuracion/usuarios';
  if (tipo === 'enlace_externo') return persona.externa ? '/mi-empresa' : '/configuracion/empresas-externas';
  if (tipo === 'casos_liberados') return '/tickets/asignacion';
  if (tipo === 'orden_vencida') return '/preventivo';
  if (tipo === 'preventivo_proximo' && id) return esEquipo(persona) ? `/preventivo/ordenes/${id}` : null;
  return null;
}

export function idDeActa(clave: string): string | undefined {
  const [tipo = '', dato] = clave.split(':');
  return DE_ACTA.test(tipo) ? uuidValido(dato) : undefined;
}
