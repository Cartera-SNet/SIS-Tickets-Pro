export type Unidad = 'MINUTOS' | 'HORAS' | 'DIAS_HABILES';

export type HorarioHabil = {
  inicioMinuto: number;
  finMinuto: number;
  dias: number[];
};

export const HORARIO_DEFECTO: HorarioHabil = {
  inicioMinuto: 8 * 60,
  finMinuto: 17 * 60,
  dias: [1, 2, 3, 4, 5],
};

export type ImpactoCaso = { puedeTrabajar: boolean; personas: number; areaCompleta: boolean };

/**
 * Lee cómo afecta el caso a partir de lo que la persona ya contó.
 * Si no dice que no puede trabajar ni que afecta a otros, se toma como que puede seguir.
 */
export function impactoDesdeTexto(texto: string): ImpactoCaso {
  const t = texto
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase();
  const area =
    /\b(toda (el area|la sede|la oficina|la clinica)|area (completa|detenida)|nadie puede trabajar|todos (estan|quedaron) (sin|detenidos))\b/.test(
      t,
    );
  if (area) return { puedeTrabajar: false, personas: 5, areaCompleta: true };
  const varias = /\b(varias personas|varios usuarios|a varios|mis companeros|varias companeras)\b/.test(t);
  const detenido =
    /\b(no puedo trabajar|no podemos trabajar|no puedo atender|no puedo seguir trabajando|no me deja trabajar|me impide trabajar|sin poder trabajar|estoy detenid[oa])\b/.test(
      t,
    );
  if (detenido && varias) return { puedeTrabajar: false, personas: 5, areaCompleta: false };
  if (detenido) return { puedeTrabajar: false, personas: 1, areaCompleta: false };
  if (varias) return { puedeTrabajar: true, personas: 2, areaCompleta: false };
  return { puedeTrabajar: true, personas: 1, areaCompleta: false };
}

/** Frase corta del impacto ya registrado, para que ASIS no lo vuelva a preguntar. */
export function textoDeImpacto(impacto: {
  puedeTrabajar?: boolean | null;
  personas?: number | null;
  areaCompleta?: boolean;
  prioridad?: string | null;
}): string {
  const puede = impacto.puedeTrabajar;
  const personas = impacto.personas ?? 1;
  const que =
    impacto.areaCompleta || (puede === false && personas >= 5)
      ? 'toda el área está detenida'
      : puede === false
        ? 'la persona no puede trabajar'
        : personas > 1
          ? 'afecta a varias personas, pero pueden trabajar'
          : 'la persona puede seguir trabajando';
  const prioridad = impacto.prioridad ? ` Prioridad ya calculada: ${impacto.prioridad}.` : '';
  return `Impacto ya indicado: ${que}.${prioridad} No preguntes cómo le afecta: usa este dato.`;
}

export function prioridadPorImpacto(impacto: {
  puedeTrabajar: boolean;
  personas: number;
  areaCompleta: boolean;
}): 'CRITICA' | 'ALTA' | 'MEDIA' | 'BAJA' {
  if (impacto.areaCompleta || (!impacto.puedeTrabajar && impacto.personas >= 5)) {
    return 'CRITICA';
  }
  if (!impacto.puedeTrabajar) {
    return 'ALTA';
  }
  if (impacto.personas > 1) {
    return 'MEDIA';
  }
  return 'BAJA';
}

export function sumarTiempoHabil(
  desde: Date,
  valor: number,
  unidad: Unidad,
  horario: HorarioHabil = HORARIO_DEFECTO,
): Date {
  const minutos = aMinutosHabiles(valor, unidad, horario);
  let cursor = new Date(desde.getTime());
  cursor = saltarAHorario(cursor, horario);
  let restantes = minutos;
  while (restantes > 0) {
    const minutoDelDia = cursor.getHours() * 60 + cursor.getMinutes();
    const hastaCierre = horario.finMinuto - minutoDelDia;
    const paso = Math.min(restantes, hastaCierre);
    cursor = new Date(cursor.getTime() + paso * 60_000);
    restantes -= paso;
    if (restantes > 0) {
      cursor = saltarAHorario(cursor, horario);
    }
  }
  return cursor;
}

function aMinutosHabiles(valor: number, unidad: Unidad, horario: HorarioHabil): number {
  if (unidad === 'MINUTOS') return valor;
  if (unidad === 'HORAS') return valor * 60;
  return valor * (horario.finMinuto - horario.inicioMinuto);
}

function saltarAHorario(fecha: Date, horario: HorarioHabil): Date {
  const cursor = new Date(fecha.getTime());
  for (let i = 0; i < 14; i += 1) {
    const dia = cursor.getDay();
    const minuto = cursor.getHours() * 60 + cursor.getMinutes();
    if (horario.dias.includes(dia) && minuto >= horario.inicioMinuto && minuto < horario.finMinuto) {
      return cursor;
    }
    if (horario.dias.includes(dia) && minuto < horario.inicioMinuto) {
      cursor.setHours(Math.floor(horario.inicioMinuto / 60), horario.inicioMinuto % 60, 0, 0);
      return cursor;
    }
    cursor.setDate(cursor.getDate() + 1);
    cursor.setHours(Math.floor(horario.inicioMinuto / 60), horario.inicioMinuto % 60, 0, 0);
  }
  return cursor;
}
