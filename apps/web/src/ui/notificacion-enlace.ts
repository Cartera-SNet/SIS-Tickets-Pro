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
  // Aviso de usuario nuevo: lleva a la lista de usuarios para asignarle el rol.
  if (/^usuario_nuevo/.test(evento)) {
    return '/configuracion/usuarios';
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
  // Los demás avisos de un ticket empiezan por su tipo y el id del ticket: «asignado:<ticketId>:…».
  const generico = evento.match(/^[a-z_]+:([0-9a-f-]{36})/i);
  if (generico) {
    return `/tickets/${generico[1]}`;
  }
  const numero = (aviso.titulo ?? '').match(/\b(MA|AC)-\d+\b/i);
  if (numero) {
    return `/tickets?q=${encodeURIComponent(numero[0])}`;
  }
  return null;
}

/** Texto corto de lo que hace el enlace de un aviso. */
export function etiquetaDeEnlace(destino: string): string {
  if (destino.startsWith('/configuracion/usuarios') || destino.startsWith('/mi-empresa')) return 'Asignar rol';
  if (destino.includes('tab=hilo')) return 'Abrir conversación';
  return 'Abrir ticket';
}
