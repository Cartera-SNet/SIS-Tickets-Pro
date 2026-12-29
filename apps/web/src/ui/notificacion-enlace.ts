const DE_TICKET =
  /^(ticket_creado|resuelto|por_vencer|sin_asignar_largo|solicitud_asignada|nivel|asignado|tecnico|descartado|informacion_usuario):([0-9a-f-]{36})/i;

/** Ruta que abre un aviso. El servidor guarda la ruta correcta en cada aviso. */
export function enlaceDeNotificacion(aviso: {
  evento?: string | null;
  titulo?: string | null;
  enlace?: string | null;
  ticketId?: string | null;
}): string | null {
  if (aviso.enlace) {
    return aviso.enlace;
  }
  if (aviso.ticketId && /^[0-9a-f-]{36}$/i.test(aviso.ticketId)) {
    return `/tickets/${aviso.ticketId}?tab=hilo`;
  }
  const evento = aviso.evento ?? '';
  if (/^usuario_nuevo/.test(evento)) {
    return '/configuracion/usuarios';
  }
  if (/^enlace_externo/.test(evento)) {
    return '/configuracion/empresas-externas';
  }
  if (/^casos_liberados/.test(evento)) {
    return '/tickets/asignacion';
  }
  if (/^orden_vencida/.test(evento)) {
    return '/preventivo';
  }
  // Formato: msg:<ticketId>:<mensajeId>
  const msg = evento.match(/^msg:([0-9a-f-]{36})(?::[0-9a-f-]{36})?/i);
  if (msg) {
    return `/tickets/${msg[1]}?tab=hilo`;
  }
  const ticket = evento.match(/ticket:([0-9a-f-]{36})/i);
  if (ticket) {
    return `/tickets/${ticket[1]}?tab=hilo`;
  }
  const deTicket = evento.match(DE_TICKET);
  if (deTicket) {
    return `/tickets/${deTicket[2]}`;
  }
  const numero = (aviso.titulo ?? '').match(/\bMA-\d+\b/i);
  if (numero) {
    return `/tickets?q=${encodeURIComponent(numero[0])}`;
  }
  return null;
}

/** Texto corto de lo que hace el enlace de un aviso. */
export function etiquetaDeEnlace(destino: string): string {
  if (destino.startsWith('/notificaciones')) return 'Ver avisos';
  if (destino.startsWith('/configuracion/usuarios')) return 'Asignar rol';
  if (destino.startsWith('/mi-empresa')) return 'Abrir mi empresa';
  if (destino.startsWith('/configuracion/empresas-externas')) return 'Ver empresas externas';
  if (destino.startsWith('/tickets/asignacion')) return 'Asignar casos';
  if (destino.startsWith('/firmar/')) return 'Firmar acta';
  if (destino.startsWith('/actas')) return 'Abrir acta';
  if (destino.startsWith('/preventivo')) return 'Ver preventivo';
  if (destino.includes('tab=hilo')) return 'Abrir conversación';
  return 'Abrir ticket';
}
