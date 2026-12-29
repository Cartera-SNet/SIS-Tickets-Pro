import { etiquetaEstado } from './etiquetas';

const ETIQUETA_EVENTO: Record<string, string> = {
  creacion: 'Creación del ticket',
  asignacion: 'Asignación',
  escalamiento: 'Escalamiento',
  cambio_estado: 'Cambio de estado',
  validacion: 'Paso a validación',
  confirmacion: 'Confirmación del solicitante',
  reapertura: 'Reapertura',
  cierre_automatico: 'Cierre automático (24 h)',
  mensaje: 'Mensaje',
  decision_agente: 'Decisión del agente IA',
  entrega_whatsapp: 'Entrega WhatsApp',
  firma: 'Firma de acta',
  acta_generada: 'Acta generada',
  respuesta_soporte: 'Respuesta al solicitante',
  equipo: 'Equipo del inventario',
};

function textoDe(valor: unknown): string {
  if (valor == null) return '';
  if (typeof valor === 'string' || typeof valor === 'number' || typeof valor === 'boolean') {
    return String(valor);
  }
  try {
    return JSON.stringify(valor);
  } catch {
    return '';
  }
}

export function etiquetaEventoTrazabilidad(tipo: string): string {
  return ETIQUETA_EVENTO[tipo] || tipo.replace(/_/g, ' ');
}

export function detalleEventoTrazabilidad(tipo: string, detalle: unknown): string {
  const datos = (detalle && typeof detalle === 'object' ? detalle : {}) as Record<string, unknown>;
  switch (tipo) {
    case 'creacion':
      return [
        datos.creadoPorNombre ? `Creado por ${textoDe(datos.creadoPorNombre)}` : '',
        datos.equipoNombre ? `Equipo ${textoDe(datos.equipoNombre)}` : '',
        datos.equipoSerial ? `Serial ${textoDe(datos.equipoSerial)}` : '',
        datos.prioridad ? `Prioridad ${textoDe(datos.prioridad)}` : '',
      ]
        .filter(Boolean)
        .join(' · ');
    case 'equipo':
      return datos.equipoNombre ? `Enlazado a ${textoDe(datos.equipoNombre)}` : 'Se quitó el equipo enlazado';
    case 'asignacion':
      return [
        datos.responsableNombre ? `Asignado a ${textoDe(datos.responsableNombre)}` : '',
        datos.asignadoPorNombre ? `por ${textoDe(datos.asignadoPorNombre)}` : '',
        datos.nivel ? `Nivel ${textoDe(datos.nivel)}` : '',
      ]
        .filter(Boolean)
        .join(' · ');
    case 'escalamiento':
      return [
        datos.nivel ? `Nivel destino ${textoDe(datos.nivel)}` : '',
        datos.responsableNombre ? `Responsable ${textoDe(datos.responsableNombre)}` : '',
        datos.observacion ? `Motivo: ${textoDe(datos.observacion)}` : '',
      ]
        .filter(Boolean)
        .join(' · ');
    case 'validacion':
    case 'cambio_estado':
      return [
        datos.estado ? `Estado ${etiquetaEstado(String(datos.estado))}` : '',
        datos.nivel ? `Nivel ${textoDe(datos.nivel)}` : '',
        datos.solucionAplicada ? `Solución: ${textoDe(datos.solucionAplicada)}` : '',
        datos.causa ? `Causa: ${textoDe(datos.causa)}` : '',
      ]
        .filter(Boolean)
        .join(' · ');
    case 'confirmacion':
      return [
        'Solicitante confirmó el cierre',
        datos.calificacion != null ? `Calificación ${textoDe(datos.calificacion)}` : '',
      ]
        .filter(Boolean)
        .join(' · ');
    case 'reapertura':
      return [
        'El solicitante reportó inconvenientes',
        datos.comentario ? `Comentario: ${textoDe(datos.comentario)}` : '',
      ]
        .filter(Boolean)
        .join(' · ');
    case 'cierre_automatico':
      return textoDe(datos.motivo) || 'Cierre por falta de confirmación en 24 horas';
    case 'mensaje':
    case 'respuesta_soporte':
      return textoDe(datos.contenido) || textoDe(datos.mensaje) || '';
    default:
      return Object.entries(datos)
        .map(([clave, valor]) => `${clave}: ${textoDe(valor)}`)
        .join(' · ');
  }
}
