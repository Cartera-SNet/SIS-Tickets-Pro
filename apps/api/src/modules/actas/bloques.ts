export type BloquesActa = {
  identificacion: { numero: string; version: number; referencia: string; ticketId?: string };
  personas: { solicitante: string; sede: string; ubicacion: string; tecnico?: string; empresa?: string };
  equipo: { placa: string | null; serial: string | null; nombre?: string | null };
  fechas: {
    apertura: string;
    solucion: string | null;
    atencion?: string | null;
    cierre?: string | null;
  };
  trabajo: { diagnostico: string; actividades: string; repuestos: string; estadoFinal: string };
  checklist: unknown[];
  observaciones: string;
  evidencias?: string[];
  confirmacionSolicitante?: string | null;
  firmas: [];
};

export function armarBloques(entrada: {
  numero: string;
  version: number;
  referencia: string;
  ticketId?: string;
  solicitante: string;
  tecnico?: string;
  empresa?: string;
  sede: string;
  ubicacion: string;
  placa: string | null;
  serial: string | null;
  nombreEquipo?: string | null;
  apertura: Date;
  atencion?: Date | null;
  solucion: Date | null;
  cierre?: Date | null;
  diagnostico: string;
  actividades: string;
  repuestos: string;
  estadoFinal: string;
  checklist: unknown[];
  observaciones: string;
  evidencias?: string[];
  confirmacionSolicitante?: string | null;
}): BloquesActa {
  return {
    identificacion: {
      numero: entrada.numero,
      version: entrada.version,
      referencia: entrada.referencia,
      ticketId: entrada.ticketId,
    },
    personas: {
      solicitante: entrada.solicitante,
      sede: entrada.sede,
      ubicacion: entrada.ubicacion,
      tecnico: entrada.tecnico,
      empresa: entrada.empresa,
    },
    equipo: {
      placa: entrada.placa,
      serial: entrada.serial,
      nombre: entrada.nombreEquipo ?? null,
    },
    fechas: {
      apertura: entrada.apertura.toISOString(),
      atencion: entrada.atencion?.toISOString() ?? null,
      solucion: entrada.solucion?.toISOString() ?? null,
      cierre: entrada.cierre?.toISOString() ?? null,
    },
    trabajo: {
      diagnostico: entrada.diagnostico.trim(),
      actividades: entrada.actividades.trim(),
      repuestos: entrada.repuestos.trim(),
      estadoFinal: entrada.estadoFinal.trim(),
    },
    checklist: entrada.checklist,
    observaciones: entrada.observaciones.trim(),
    evidencias: entrada.evidencias ?? [],
    confirmacionSolicitante: entrada.confirmacionSolicitante ?? null,
    firmas: [],
  };
}

export type FilaChequeo = { itemId: string; texto: string; resultado: string };

type ItemPlan = { id?: string; texto?: string; unidad?: string };
type Resultado = { itemId?: string; valor?: string; foto?: boolean };

/** Une la lista del plan con lo que registró el técnico, para que el acta diga qué se revisó y no solo códigos. */
export function armarChequeo(plan: unknown, resultados: unknown): FilaChequeo[] {
  const lista = Array.isArray(plan) ? plan : (plan as { items?: unknown } | null)?.items;
  const items = Array.isArray(lista) ? (lista as ItemPlan[]) : [];
  const filas = Array.isArray(resultados) ? (resultados as Resultado[]) : [];
  return filas.map((fila) => {
    const item = items.find((candidato) => candidato.id === fila.itemId);
    const valor = fila.valor?.trim();
    const texto = valor === 'si' ? 'Sí' : valor === 'no' ? 'No' : valor;
    const medida = texto && item?.unidad ? `${texto} ${item.unidad}` : texto;
    const partes = [medida, fila.foto ? 'Foto registrada' : null].filter(Boolean);
    return {
      itemId: fila.itemId ?? '',
      texto: item?.texto ?? fila.itemId ?? 'Ítem',
      resultado: partes.join(' · ') || 'Sin registrar',
    };
  });
}
