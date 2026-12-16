/** Qué tipo de aviso es y cómo se cuenta en el modal: títulos claros para quien lo lee, sin jerga. */

export type TipoAviso =
  | 'asignado'
  | 'solicitud_asignada'
  | 'tecnico'
  | 'resuelto'
  | 'mensaje'
  | 'acta'
  | 'firma_rechazada'
  | 'preventivo'
  | 'sin_tecnico'
  | 'usuario'
  | 'general';

export type TonoAviso = 'verde' | 'azul' | 'naranja' | 'rojo';

export type AvisoDescrito = {
  tipo: TipoAviso;
  tono: TonoAviso;
  /** Etiqueta pequeña sobre el título. */
  etiqueta: string;
  /** Lo que pasó, en una frase. */
  encabezado: string;
  /** Texto del botón principal. */
  accion: string;
  /** Número del ticket (MA-0023), si el aviso lo trae. */
  numero: string | null;
  /** Asunto del ticket o texto principal. */
  asunto: string;
  /** Datos cortos: quién, en qué empresa, qué nivel. */
  filas: { etiqueta: string; valor: string }[];
  /** Qué se espera de la persona, si aplica. */
  pista: string | null;
};

type Entrada = { evento?: string | null; titulo?: string | null; cuerpo?: string | null };

const NUMERO = /\b(?:MA|AC)-\d+\b/i;

const TIPOS: {
  patron: RegExp;
  tipo: TipoAviso;
  tono: TonoAviso;
  etiqueta: string;
  encabezado: string;
  accion: string;
}[] = [
  {
    patron: /^(asignado|nivel):/,
    tipo: 'asignado',
    tono: 'azul',
    etiqueta: 'Ticket asignado',
    encabezado: 'Te asignaron un ticket',
    accion: 'Abrir ticket',
  },
  {
    patron: /^solicitud_asignada:/,
    tipo: 'solicitud_asignada',
    tono: 'verde',
    etiqueta: 'Solicitud asignada',
    encabezado: 'Tu solicitud ya fue asignada',
    accion: 'Ver mi solicitud',
  },
  {
    patron: /^tecnico:/,
    tipo: 'tecnico',
    tono: 'naranja',
    etiqueta: 'Necesita técnico',
    encabezado: 'Un caso espera técnico',
    accion: 'Asignar técnico',
  },
  {
    patron: /^resuelto:/,
    tipo: 'resuelto',
    tono: 'verde',
    etiqueta: 'Solicitud resuelta',
    encabezado: 'Tu solicitud quedó resuelta',
    accion: 'Ver mi solicitud',
  },
  {
    patron: /^msg:/,
    tipo: 'mensaje',
    tono: 'azul',
    etiqueta: 'Mensaje nuevo',
    encabezado: 'Tienes un mensaje nuevo',
    accion: 'Responder',
  },
  {
    patron: /^(acta_pendiente|recordatorio_firma)/,
    tipo: 'acta',
    tono: 'naranja',
    etiqueta: 'Acta',
    encabezado: 'Hay un acta por firmar',
    accion: 'Abrir',
  },
  {
    patron: /^acta_cerrada:/,
    tipo: 'acta',
    tono: 'verde',
    etiqueta: 'Acta',
    encabezado: 'Un acta quedó firmada',
    accion: 'Abrir',
  },
  {
    patron: /^firma_rechazada:/,
    tipo: 'firma_rechazada',
    tono: 'rojo',
    etiqueta: 'Firma rechazada',
    encabezado: 'Rechazaron la firma de un acta',
    accion: 'Abrir',
  },
  {
    patron: /^preventivo_proximo/,
    tipo: 'preventivo',
    tono: 'azul',
    etiqueta: 'Mantenimiento',
    encabezado: 'Se acerca un mantenimiento',
    accion: 'Abrir',
  },
  {
    patron: /^sin_asignar_largo:/,
    tipo: 'sin_tecnico',
    tono: 'rojo',
    etiqueta: 'Sin técnico',
    encabezado: 'Un caso lleva horas sin técnico',
    accion: 'Asignar técnico',
  },
  {
    patron: /^(usuario_nuevo|enlace_externo|casos_liberados)/,
    tipo: 'usuario',
    tono: 'azul',
    etiqueta: 'Usuarios',
    encabezado: 'Hay algo por revisar en usuarios',
    accion: 'Revisar usuarios',
  },
];

function recortar(texto: string): string {
  return texto.replace(/\s+/g, ' ').trim();
}

export function describirAviso(aviso: Entrada): AvisoDescrito {
  const evento = aviso.evento ?? '';
  const titulo = recortar(aviso.titulo ?? '');
  const cuerpo = recortar(aviso.cuerpo ?? '');
  const numero = (NUMERO.exec(titulo) ?? NUMERO.exec(cuerpo))?.[0]?.toUpperCase() ?? null;
  const base = TIPOS.find((fila) => fila.patron.test(evento));
  if (!base) {
    return {
      tipo: 'general',
      tono: 'azul',
      etiqueta: 'Notificación',
      encabezado: titulo || 'Nueva notificación',
      accion: 'Abrir',
      numero,
      asunto: cuerpo,
      filas: [],
      pista: null,
    };
  }
  const filas: { etiqueta: string; valor: string }[] = [];
  let encabezado = base.encabezado;
  let asunto = cuerpo;
  let pista: string | null = null;

  if (base.tipo === 'asignado') {
    const empresa = /\bpara (.+)$/.exec(titulo)?.[1];
    if (empresa) filas.push({ etiqueta: 'Empresa', valor: empresa });
    const nivel = /escaló a (N\d)/i.exec(titulo)?.[1];
    if (nivel) filas.push({ etiqueta: 'Nivel', valor: nivel.toUpperCase() });
  } else if (base.tipo === 'solicitud_asignada') {
    const partes = /^(.+?) la atenderá\.\s*(.*)$/.exec(cuerpo);
    if (partes) {
      filas.push({ etiqueta: 'Técnico', valor: partes[1]! });
      asunto = partes[2] ?? '';
    }
    if (/^Cambió el técnico/i.test(titulo)) encabezado = 'Cambió el técnico de tu solicitud';
  } else if (base.tipo === 'tecnico') {
    const quien = /:\s*(.+?) pide un técnico/i.exec(titulo)?.[1];
    if (quien) filas.push({ etiqueta: 'Lo pidió', valor: quien });
    const asignalo = /\s*Asígnalo a un técnico\.?$/i;
    if (asignalo.test(asunto)) {
      asunto = asunto.replace(asignalo, '').replace(/\.$/, '');
      pista = 'Asígnalo a un técnico.';
    }
  } else if (base.tipo === 'resuelto') {
    if (!asunto) asunto = titulo;
  }
  return { ...base, encabezado, numero, asunto, filas, pista };
}
