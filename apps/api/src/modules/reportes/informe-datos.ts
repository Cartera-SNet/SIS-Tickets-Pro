/**
 * Cuentas del informe de Excel. Son funciones puras (sin base de datos ni Excel) para poder probarlas.
 * Todo lo que el informe muestra sale de aquí; el dibujo está en `informe-excel.ts`.
 */

import { ESTADOS_EN_ATENCION } from '../tickets/bandeja';

export const ESTADOS_FINALES = ['CERRADO', 'CERRADO_CON_ACTA', 'CERRADO_SIN_FIRMA', 'CANCELADO', 'DESCARTADO'] as const;
const CERRADOS = new Set<string>(ESTADOS_FINALES);
const NO_CUENTAN_ANS = new Set<string>(['CANCELADO', 'DESCARTADO']);
const EN_ATENCION = new Set<string>([...ESTADOS_EN_ATENCION, 'FIRMA_RECHAZADA']);

export type Situacion = 'Cerrada' | 'Resuelta' | 'Abierta' | 'Vencida';

export type SolicitudEntrada = {
  numero: string;
  tipo: string;
  canal: string;
  titulo: string;
  descripcion: string;
  categoria: string | null;
  subcategoria: string | null;
  prioridad: string | null;
  nivel: string;
  estado: string;
  solicitante: string;
  area: string | null;
  sede: string | null;
  ubicacion: string | null;
  equipoId: string | null;
  equipo: string | null;
  serial: string | null;
  responsable: string | null;
  fechaCreacion: Date;
  fechaObjetivoSolucion: Date | null;
  fechaResolucion: Date | null;
  fechaCierre: Date | null;
  calificacion: number | null;
  solucion: string | null;
  escalamientos: number;
};

export type Solicitud = SolicitudEntrada & {
  situacion: Situacion;
  /** Horas desde que se creó hasta que se resolvió (o cerró). Vacío si sigue abierta. */
  horasSolucion: number | null;
  /** Sí / No / null (null: aún no se puede saber o no tiene fecha límite). */
  cumplioAns: boolean | null;
  anio: number;
  mes: number;
  diaSemana: number;
};

export type OrdenEntrada = {
  numero: string;
  plan: string;
  tipoEquipo: string;
  frecuencia: string;
  equipo: string;
  sede: string | null;
  tecnico: string | null;
  fechaProgramada: Date;
  estado: string;
};

const HORA = 60 * 60 * 1000;

/** Resuelta o cerrada: ya no hay nada pendiente del equipo de soporte. */
export const estaResuelta = (s: Pick<Solicitud, 'situacion'>) =>
  s.situacion === 'Cerrada' || s.situacion === 'Resuelta';

/** Las fechas se guardan en UTC; Colombia no tiene horario de verano (siempre UTC-5). */
export function aHoraColombia(fecha: Date): Date {
  return new Date(fecha.getTime() - 5 * HORA);
}

export type Medible = Pick<
  SolicitudEntrada,
  'estado' | 'fechaCreacion' | 'fechaObjetivoSolucion' | 'fechaResolucion' | 'fechaCierre'
>;

/** Única forma de medir solución y ANS: la usan el resumen de Reportes y el Excel. */
export function medirSolicitud(
  entrada: Medible,
  ahora: Date,
): Pick<Solicitud, 'situacion' | 'horasSolucion' | 'cumplioAns'> {
  const cerrada = CERRADOS.has(entrada.estado);
  // Un ticket que volvió a atención sigue pendiente aunque conserve fechas de una solución anterior.
  const fin = EN_ATENCION.has(entrada.estado) ? null : (entrada.fechaResolucion ?? entrada.fechaCierre);
  const horas = fin ? Math.max(0, (fin.getTime() - entrada.fechaCreacion.getTime()) / HORA) : null;
  const objetivo = entrada.fechaObjetivoSolucion;
  const vencida = !cerrada && !fin && Boolean(objetivo && objetivo.getTime() < ahora.getTime());
  let cumplio: boolean | null = null;
  if (objetivo && !NO_CUENTAN_ANS.has(entrada.estado)) {
    if (fin) cumplio = fin.getTime() <= objetivo.getTime();
    else if (objetivo.getTime() < ahora.getTime()) cumplio = false;
  }
  return {
    situacion: cerrada ? 'Cerrada' : fin ? 'Resuelta' : vencida ? 'Vencida' : 'Abierta',
    horasSolucion: horas,
    cumplioAns: cumplio,
  };
}

export function enriquecer(entrada: SolicitudEntrada, ahora: Date): Solicitud {
  const local = aHoraColombia(entrada.fechaCreacion);
  return {
    ...entrada,
    ...(EN_ATENCION.has(entrada.estado) ? { fechaResolucion: null } : {}),
    ...medirSolicitud(entrada, ahora),
    anio: local.getUTCFullYear(),
    mes: local.getUTCMonth() + 1,
    diaSemana: local.getUTCDay(),
  };
}

export type FilaRanking = {
  nombre: string;
  total: number;
  porcentaje: number;
  resueltas: number;
  vencidas: number;
  horasPromedio: number | null;
  cumplimientoAns: number | null;
  satisfaccion: number | null;
};

function promedio(valores: number[]): number | null {
  return valores.length ? valores.reduce((a, b) => a + b, 0) / valores.length : null;
}

/** Agrupa por una etiqueta y devuelve lo más frecuente primero. */
export function ranking(solicitudes: Solicitud[], etiqueta: (s: Solicitud) => string): FilaRanking[] {
  const grupos = new Map<string, Solicitud[]>();
  for (const solicitud of solicitudes) {
    const clave = etiqueta(solicitud);
    grupos.set(clave, [...(grupos.get(clave) ?? []), solicitud]);
  }
  const total = solicitudes.length || 1;
  return [...grupos.entries()]
    .map(([nombre, lista]) => {
      const conAns = lista.filter((s) => s.cumplioAns !== null);
      return {
        nombre,
        total: lista.length,
        porcentaje: lista.length / total,
        resueltas: lista.filter(estaResuelta).length,
        vencidas: lista.filter((s) => s.situacion === 'Vencida').length,
        horasPromedio: promedio(lista.map((s) => s.horasSolucion).filter((h): h is number => h !== null)),
        cumplimientoAns: conAns.length ? conAns.filter((s) => s.cumplioAns).length / conAns.length : null,
        satisfaccion: promedio(lista.map((s) => s.calificacion).filter((c): c is number => c !== null)),
      };
    })
    .sort((a, b) => b.total - a.total || a.nombre.localeCompare(b.nombre, 'es'));
}

export const MESES = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
];
export const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];

export function etiquetaMes(anio: number, mes: number): string {
  return `${MESES[mes - 1]} ${anio}`;
}

/** Meses en orden cronológico, incluyendo los que no tuvieron solicitudes (salen en 0). */
export function porMes(
  solicitudes: Solicitud[],
): { etiqueta: string; total: number; correctivos: number; preventivos: number }[] {
  if (solicitudes.length === 0) return [];
  const claves = solicitudes.map((s) => s.anio * 12 + (s.mes - 1));
  const primero = Math.min(...claves);
  const ultimo = Math.max(...claves);
  const filas: { etiqueta: string; total: number; correctivos: number; preventivos: number }[] = [];
  for (let clave = primero; clave <= ultimo; clave += 1) {
    const anio = Math.floor(clave / 12);
    const mes = (clave % 12) + 1;
    const delMes = solicitudes.filter((s) => s.anio === anio && s.mes === mes);
    filas.push({
      etiqueta: etiquetaMes(anio, mes),
      total: delMes.length,
      correctivos: delMes.filter((s) => s.tipo === 'CORRECTIVO').length,
      preventivos: delMes.filter((s) => s.tipo === 'PREVENTIVO').length,
    });
  }
  return filas;
}

/** Lunes a domingo (el orden que usa la gente en el trabajo). */
export function porDiaSemana(solicitudes: Solicitud[]): { etiqueta: string; total: number }[] {
  const orden = [1, 2, 3, 4, 5, 6, 0];
  return orden.map((dia) => ({ etiqueta: DIAS[dia], total: solicitudes.filter((s) => s.diaSemana === dia).length }));
}

export type ResumenGeneral = {
  total: number;
  correctivos: number;
  preventivos: number;
  abiertas: number;
  resueltas: number;
  vencidas: number;
  escaladas: number;
  cumplimientoAns: number | null;
  satisfaccion: number | null;
  calificadas: number;
  horasPromedio: number | null;
};

export function resumenGeneral(solicitudes: Solicitud[]): ResumenGeneral {
  const conAns = solicitudes.filter((s) => s.cumplioAns !== null);
  const calificaciones = solicitudes.map((s) => s.calificacion).filter((c): c is number => c !== null);
  return {
    total: solicitudes.length,
    correctivos: solicitudes.filter((s) => s.tipo === 'CORRECTIVO').length,
    preventivos: solicitudes.filter((s) => s.tipo === 'PREVENTIVO').length,
    abiertas: solicitudes.filter((s) => !estaResuelta(s)).length,
    resueltas: solicitudes.filter(estaResuelta).length,
    vencidas: solicitudes.filter((s) => s.situacion === 'Vencida').length,
    escaladas: solicitudes.filter((s) => s.nivel !== 'N1').length,
    cumplimientoAns: conAns.length ? conAns.filter((s) => s.cumplioAns).length / conAns.length : null,
    satisfaccion: promedio(calificaciones),
    calificadas: calificaciones.length,
    horasPromedio: promedio(solicitudes.map((s) => s.horasSolucion).filter((h): h is number => h !== null)),
  };
}

export type ResumenPreventivo = {
  total: number;
  cerradasConActa: number;
  vencidas: number;
  pendientes: number;
  cumplimiento: number | null;
  porEstado: { nombre: string; total: number }[];
  porPlan: { nombre: string; total: number; cerradas: number }[];
};

export function resumenPreventivo(
  ordenes: OrdenEntrada[],
  nombreEstado: (codigo: string) => string,
): ResumenPreventivo {
  const porEstadoMapa = new Map<string, number>();
  const porPlanMapa = new Map<string, { total: number; cerradas: number }>();
  for (const orden of ordenes) {
    porEstadoMapa.set(orden.estado, (porEstadoMapa.get(orden.estado) ?? 0) + 1);
    const plan = porPlanMapa.get(orden.plan) ?? { total: 0, cerradas: 0 };
    plan.total += 1;
    if (orden.estado === 'CERRADA_CON_ACTA') plan.cerradas += 1;
    porPlanMapa.set(orden.plan, plan);
  }
  const cerradas = ordenes.filter((o) => o.estado === 'CERRADA_CON_ACTA').length;
  return {
    total: ordenes.length,
    cerradasConActa: cerradas,
    vencidas: ordenes.filter((o) => o.estado === 'VENCIDA').length,
    pendientes: ordenes.filter((o) => !['CERRADA_CON_ACTA', 'VENCIDA'].includes(o.estado)).length,
    cumplimiento: ordenes.length ? cerradas / ordenes.length : null,
    porEstado: [...porEstadoMapa.entries()]
      .map(([codigo, total]) => ({ nombre: nombreEstado(codigo), total }))
      .sort((a, b) => b.total - a.total),
    porPlan: [...porPlanMapa.entries()]
      .map(([nombre, datos]) => ({ nombre, ...datos }))
      .sort((a, b) => b.total - a.total),
  };
}

/** Frases listas para leer: lo más pedido, lo más lento, lo más urgente. Sin datos no se inventa nada. */
export function conclusiones(
  solicitudes: Solicitud[],
  rankings: { categorias: FilaRanking[]; areas: FilaRanking[]; equipos: FilaRanking[]; sedes: FilaRanking[] },
  meses: { etiqueta: string; total: number }[],
  dias: { etiqueta: string; total: number }[],
): string[] {
  if (solicitudes.length === 0) return ['No hubo solicitudes en el periodo elegido.'];
  const pct = (valor: number) => `${(valor * 100).toFixed(0)} %`;
  const frases: string[] = [];
  const cat = rankings.categorias.find((f) => f.nombre !== 'Sin categoría') ?? rankings.categorias[0];
  if (cat)
    frases.push(
      `La categoría con más solicitudes fue «${cat.nombre}»: ${cat.total} (${pct(cat.porcentaje)} del total).`,
    );
  const area = rankings.areas.find((f) => f.nombre !== 'Sin área') ?? rankings.areas[0];
  if (area) frases.push(`El área que más pidió ayuda fue «${area.nombre}»: ${area.total} solicitudes.`);
  const sede = rankings.sedes[0];
  if (sede && rankings.sedes.length > 1)
    frases.push(`La sede con más solicitudes fue «${sede.nombre}»: ${sede.total}.`);
  const equipo = rankings.equipos.find((f) => f.nombre !== 'Sin equipo');
  if (equipo) frases.push(`El equipo con más casos fue «${equipo.nombre}»: ${equipo.total} (conviene revisarlo).`);
  const mes = [...meses].sort((a, b) => b.total - a.total)[0];
  if (mes && meses.length > 1) frases.push(`El mes más activo fue ${mes.etiqueta}: ${mes.total} solicitudes.`);
  const dia = [...dias].sort((a, b) => b.total - a.total)[0];
  if (dia && dia.total > 0) frases.push(`El día de la semana con más solicitudes fue el ${dia.etiqueta}.`);
  const lenta = rankings.categorias
    .filter((f) => f.horasPromedio !== null && f.total >= 3)
    .sort((a, b) => (b.horasPromedio ?? 0) - (a.horasPromedio ?? 0))[0];
  if (lenta)
    frases.push(
      `La categoría que más tarda en solucionarse es «${lenta.nombre}»: ${(lenta.horasPromedio ?? 0).toFixed(1)} horas en promedio.`,
    );
  const vencidas = solicitudes.filter((s) => s.situacion === 'Vencida').length;
  if (vencidas > 0)
    frases.push(
      `Hay ${vencidas} solicitud${vencidas === 1 ? '' : 'es'} vencida${vencidas === 1 ? '' : 's'} sin resolver.`,
    );
  return frases;
}

/** Nombre del equipo para agrupar: placa o serial primero, luego lo que se capturó en el ticket. */
export function etiquetaEquipo(entrada: Pick<SolicitudEntrada, 'equipo' | 'serial'>): string {
  const nombre = entrada.equipo?.trim();
  const serial = entrada.serial?.trim();
  if (nombre && serial && !nombre.includes(serial)) return `${nombre} · ${serial}`;
  return nombre || serial || 'Sin equipo';
}
