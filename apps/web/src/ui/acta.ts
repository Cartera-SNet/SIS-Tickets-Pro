export const ROL_FIRMA: Record<string, string> = { TECNICO: 'Técnico de soporte', SOLICITANTE: 'Solicitante' };

export const METODO_FIRMA: Record<string, string> = {
  DISPOSITIVO_TECNICO: 'En el equipo del técnico, con código',
  ENLACE: 'Enlace de un solo uso',
  CORREO: 'Confirmación por correo',
  SESION_WEB: 'Sesión en el sistema',
};

export const ESTADO_ACTA: Record<string, string> = {
  PENDIENTE_DE_FIRMA: 'Pendiente de firma',
  CERRADO_CON_ACTA: 'Cerrada con acta',
  CERRADO_SIN_FIRMA: 'Cerrada sin firma',
  FIRMA_RECHAZADA: 'Firma rechazada',
};

export function fechaActa(valor: string): string {
  const fecha = new Date(valor);
  if (Number.isNaN(fecha.getTime())) return valor;
  return new Intl.DateTimeFormat('es-CO', {
    timeZone: 'America/Bogota',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).format(fecha);
}
