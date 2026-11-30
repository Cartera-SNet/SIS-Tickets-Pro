/** Extrae la ruta del ticket/chat desde el evento o título de una notificación. */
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
  // Formato: msg:<ticketId>:<mensajeId>
  const msg = evento.match(/^msg:([0-9a-f-]{36})(?::[0-9a-f-]{36})?/i);
  if (msg) {
    return `/tickets/${msg[1]}?tab=hilo`;
  }
  const ticket = evento.match(/ticket:([0-9a-f-]{36})/i);
  if (ticket) {
    return `/tickets/${ticket[1]}?tab=hilo`;
  }
  const numero = (aviso.titulo ?? '').match(/\b(MA|AC)-\d+\b/i);
  if (numero) {
    return `/tickets?q=${encodeURIComponent(numero[0])}`;
  }
  return null;
}
