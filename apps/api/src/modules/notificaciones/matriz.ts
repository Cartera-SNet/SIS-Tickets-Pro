export const VALORES_CANAL = ['si', 'no', 'opcional'] as const;
export type ValorCanal = (typeof VALORES_CANAL)[number];

export type FilaMatriz = {
  evento: string;
  web: ValorCanal;
  whatsapp: ValorCanal;
  correo: ValorCanal;
};

export const MATRIZ_DEFECTO: FilaMatriz[] = [
  { evento: 'ticket_asignado', web: 'si', whatsapp: 'si', correo: 'no' },
  { evento: 'informacion_usuario', web: 'si', whatsapp: 'si', correo: 'si' },
  { evento: 'nuevo_mensaje', web: 'si', whatsapp: 'si', correo: 'no' },
  { evento: 'por_vencer', web: 'si', whatsapp: 'si', correo: 'si' },
  { evento: 'ticket_resuelto', web: 'si', whatsapp: 'si', correo: 'si' },
  { evento: 'descartado', web: 'si', whatsapp: 'si', correo: 'no' },
  { evento: 'acta_pendiente', web: 'si', whatsapp: 'si', correo: 'si' },
  { evento: 'codigo_firma', web: 'no', whatsapp: 'si', correo: 'no' },
  { evento: 'recordatorio_firma', web: 'si', whatsapp: 'si', correo: 'no' },
  { evento: 'acta_cerrada', web: 'si', whatsapp: 'si', correo: 'si' },
  { evento: 'preventivo_proximo', web: 'si', whatsapp: 'si', correo: 'opcional' },
  { evento: 'orden_vencida', web: 'si', whatsapp: 'no', correo: 'si' },
  { evento: 'whatsapp_fallo', web: 'si', whatsapp: 'no', correo: 'si' },
  { evento: 'firma_rechazada', web: 'si', whatsapp: 'no', correo: 'no' },
  { evento: 'tecnico_solicitado', web: 'si', whatsapp: 'no', correo: 'no' },
  { evento: 'solicitud_asignada', web: 'si', whatsapp: 'no', correo: 'no' },
  { evento: 'usuario_nuevo', web: 'si', whatsapp: 'no', correo: 'no' },
  { evento: 'casos_liberados', web: 'si', whatsapp: 'no', correo: 'no' },
  { evento: 'sin_asignar_largo', web: 'si', whatsapp: 'no', correo: 'no' },
  { evento: 'ticket_cancelado', web: 'si', whatsapp: 'si', correo: 'si' },
];

/** Eventos que ya no se envían: si una matriz guardada los trae, se ignoran (no la invalidan). */
export const EVENTOS_RETIRADOS = new Set(['ticket_creado', 'cambio_nivel']);

/** Eventos agregados después de la primera versión: una matriz guardada sin ellos sigue siendo válida. */
const EVENTOS_NUEVOS = new Set([
  'firma_rechazada',
  'tecnico_solicitado',
  'solicitud_asignada',
  'usuario_nuevo',
  'casos_liberados',
  'sin_asignar_largo',
  'ticket_cancelado',
]);

/** Completa una matriz guardada con los eventos nuevos (con su valor por defecto). */
export function completarMatriz(filas: FilaMatriz[]): FilaMatriz[] {
  const vigentes = filas.filter((fila) => !EVENTOS_RETIRADOS.has(fila.evento));
  const presentes = new Set(vigentes.map((fila) => fila.evento));
  return [...vigentes, ...MATRIZ_DEFECTO.filter((fila) => !presentes.has(fila.evento))];
}

export type Destino = { web: boolean; whatsapp: boolean; correo: boolean };

export function canalesPara(
  fila: FilaMatriz,
  persona: { celularVerificado: boolean; correo: string | null; conectado: boolean },
): Destino {
  let web = fila.web === 'si';
  let whatsapp = fila.whatsapp === 'si';
  let correo = fila.correo === 'si';
  if (fila.evento === 'nuevo_mensaje' && persona.conectado) {
    whatsapp = false;
  }
  if (whatsapp && !persona.celularVerificado) {
    whatsapp = false;
    web = true;
    if (persona.correo) {
      correo = true;
    }
  }
  if (correo && !persona.correo) {
    correo = false;
  }
  return { web, whatsapp, correo };
}

export function matrizValida(filas: unknown): filas is FilaMatriz[] {
  if (!Array.isArray(filas) || filas.length > MATRIZ_DEFECTO.length + EVENTOS_RETIRADOS.size) {
    return false;
  }
  const eventos = new Set(MATRIZ_DEFECTO.map((fila) => fila.evento));
  const vistos = new Set<string>();
  for (const fila of filas) {
    if (!fila || typeof fila !== 'object') {
      return false;
    }
    const actual = fila as FilaMatriz;
    if ((!eventos.has(actual.evento) && !EVENTOS_RETIRADOS.has(actual.evento)) || vistos.has(actual.evento)) {
      return false;
    }
    vistos.add(actual.evento);
    if (![actual.web, actual.whatsapp, actual.correo].every((valor) => VALORES_CANAL.includes(valor))) {
      return false;
    }
  }
  return MATRIZ_DEFECTO.every((fila) => vistos.has(fila.evento) || EVENTOS_NUEVOS.has(fila.evento));
}
