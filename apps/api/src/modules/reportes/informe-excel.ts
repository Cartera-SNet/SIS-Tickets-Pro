import ExcelJS from 'exceljs';
import {
  type FilaRanking,
  type OrdenEntrada,
  type Solicitud,
  aHoraColombia,
  conclusiones,
  etiquetaEquipo,
  porDiaSemana,
  porMes,
  ranking,
  resumenGeneral,
  resumenPreventivo,
  DIAS,
  MESES,
} from './informe-datos';

/**
 * Colores del informe. Regla para que no se confundan:
 *  - verde azulado del logo = estructura (títulos, encabezados, cifras);
 *  - lima del logo = solo la línea decorativa;
 *  - semáforo (verde / ámbar / rojo) = únicamente para decir si algo está bien, por mejorar o mal;
 *  - grises = apoyo.
 */
const C = {
  teal: 'FF00968F',
  tealOscuro: 'FF007A74',
  tealClaro: 'FFE6F4F3',
  lima: 'FF84BD00',
  tinta: 'FF1F2A33',
  gris: 'FF5B6B73',
  grisLinea: 'FFD5E0E0',
  grisBanda: 'FFF3F7F7',
  blanco: 'FFFFFFFF',
  verde: 'FF1E7B4F',
  verdeFondo: 'FFE3F3EA',
  rojo: 'FFB3261E',
  rojoFondo: 'FFFBE6E4',
  ambar: 'FF8A5A00',
  ambarFondo: 'FFFFF1CC',
  neutroFondo: 'FFEDF1F2',
};

const FUENTE = 'Calibri';
const MAX_FILAS_DETALLE = 20000;

export type DatosInforme = {
  empresa: string;
  generadoPor: string;
  generadoEn: Date;
  desde: Date | null;
  hasta: Date | null;
  solicitudes: Solicitud[];
  ordenes: OrdenEntrada[];
  logo: Buffer | null;
  nombreEstado: (codigo: string) => string;
  nombreEstadoOrden: (codigo: string) => string;
  nombreFrecuencia: (codigo: string) => string;
};

type Hoja = ExcelJS.Worksheet;

function relleno(argb: string): ExcelJS.Fill {
  return { type: 'pattern', pattern: 'solid', fgColor: { argb } };
}

function fuente(opciones: Partial<ExcelJS.Font> = {}): Partial<ExcelJS.Font> {
  return { name: FUENTE, size: 11, color: { argb: C.tinta }, ...opciones };
}

const LINEA: Partial<ExcelJS.Borders> = {
  bottom: { style: 'thin', color: { argb: C.grisLinea } },
};

function fechaCorta(fecha: Date): string {
  const local = aHoraColombia(fecha);
  const dos = (n: number) => String(n).padStart(2, '0');
  return `${dos(local.getUTCDate())}/${dos(local.getUTCMonth() + 1)}/${local.getUTCFullYear()}`;
}

function textoPeriodo(desde: Date | null, hasta: Date | null, solicitudes: Solicitud[]): string {
  if (desde && hasta) return `${fechaCorta(desde)} al ${fechaCorta(hasta)}`;
  if (desde) return `Desde el ${fechaCorta(desde)}`;
  if (hasta) return `Hasta el ${fechaCorta(hasta)}`;
  if (solicitudes.length === 0) return 'Todo el historial';
  const tiempos = solicitudes.map((s) => s.fechaCreacion.getTime());
  return `Todo el historial (${fechaCorta(new Date(Math.min(...tiempos)))} al ${fechaCorta(new Date(Math.max(...tiempos)))})`;
}

/** Ancho aproximado en píxeles de las columnas de la hoja, para saber dónde empieza el título junto al logo. */
function primeraColumnaLibre(hoja: Hoja, pixelesLogo: number): number {
  let acumulado = 0;
  for (let columna = 1; columna <= 30; columna += 1) {
    acumulado += (hoja.getColumn(columna).width ?? 9) * 7 + 5;
    if (acumulado >= pixelesLogo + 16) return columna + 1;
  }
  return 4;
}

function nuevaHoja(libro: ExcelJS.Workbook, nombre: string, anchos: number[], color = C.teal): Hoja {
  const hoja = libro.addWorksheet(nombre, {
    properties: { tabColor: { argb: color }, defaultRowHeight: 18 },
    views: [{ showGridLines: false }],
    pageSetup: {
      orientation: 'landscape',
      paperSize: 1 as unknown as ExcelJS.PaperSize, // Carta, el papel que se usa en Colombia
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.6, header: 0.3, footer: 0.3 },
    },
    headerFooter: {
      oddFooter: '&L&8Mesa de Ayuda TI · Servicios Integrales en Sistemas&R&8Página &P de &N',
    },
  });
  anchos.forEach((ancho, indice) => {
    hoja.getColumn(indice + 1).width = ancho;
  });
  return hoja;
}

/** Logo, título y línea lima. Deja libre desde la fila 7. */
function cabecera(
  hoja: Hoja,
  libro: ExcelJS.Workbook,
  logoId: number | null,
  titulo: string,
  subtitulo: string,
  ultimaColumna: number,
) {
  for (let fila = 1; fila <= 4; fila += 1) hoja.getRow(fila).height = 22;
  if (logoId !== null) {
    hoja.addImage(logoId, { tl: { col: 0.1, row: 0.1 }, ext: { width: 124, height: 80 } });
  }
  const inicio = Math.min(primeraColumnaLibre(hoja, 124), Math.max(2, ultimaColumna - 1));
  hoja.mergeCells(1, inicio, 2, ultimaColumna);
  const celdaTitulo = hoja.getCell(1, inicio);
  celdaTitulo.value = titulo;
  celdaTitulo.font = fuente({ size: 20, bold: true, color: { argb: C.tinta } });
  celdaTitulo.alignment = { vertical: 'middle', horizontal: 'left' };
  hoja.mergeCells(3, inicio, 4, ultimaColumna);
  const celdaSub = hoja.getCell(3, inicio);
  celdaSub.value = subtitulo;
  celdaSub.font = fuente({ size: 10.5, color: { argb: C.gris } });
  celdaSub.alignment = { vertical: 'top', horizontal: 'left', wrapText: true };
  hoja.getRow(5).height = 4;
  for (let columna = 1; columna <= ultimaColumna; columna += 1) {
    hoja.getCell(5, columna).fill = relleno(C.lima);
  }
  hoja.getRow(6).height = 10;
  void libro;
}

function tituloSeccion(hoja: Hoja, fila: number, texto: string, ultimaColumna: number, nota?: string) {
  hoja.mergeCells(fila, 1, fila, ultimaColumna);
  const celda = hoja.getCell(fila, 1);
  celda.value = nota ? `${texto}   ·   ${nota}` : texto;
  celda.font = fuente({ size: 13, bold: true, color: { argb: C.tealOscuro } });
  celda.alignment = { vertical: 'middle' };
  hoja.getRow(fila).height = 24;
  for (let columna = 1; columna <= ultimaColumna; columna += 1) {
    hoja.getCell(fila, columna).border = { bottom: { style: 'medium', color: { argb: C.teal } } };
  }
}

function encabezadoTabla(hoja: Hoja, fila: number, titulos: string[], desdeColumna = 1) {
  hoja.getRow(fila).height = 30;
  titulos.forEach((titulo, indice) => {
    const celda = hoja.getCell(fila, desdeColumna + indice);
    celda.value = titulo;
    celda.fill = relleno(C.teal);
    celda.font = fuente({ bold: true, color: { argb: C.blanco }, size: 10.5 });
    celda.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    celda.border = {
      left: { style: 'thin', color: { argb: C.tealOscuro } },
      right: { style: 'thin', color: { argb: C.tealOscuro } },
    };
  });
}

function barra(valor: number, maximo: number, largo = 26): string {
  if (maximo <= 0 || valor <= 0) return '';
  return '█'.repeat(Math.max(1, Math.round((valor / maximo) * largo)));
}

function colorSemaforoAns(valor: number | null): { fondo: string; texto: string } | null {
  if (valor === null) return null;
  if (valor >= 0.9) return { fondo: C.verdeFondo, texto: C.verde };
  if (valor >= 0.7) return { fondo: C.ambarFondo, texto: C.ambar };
  return { fondo: C.rojoFondo, texto: C.rojo };
}

const COLUMNAS_RANKING = [6, 40, 13, 10, 30, 12, 11, 14, 14, 14];

/** Tabla de posiciones: la que más se repite primero, con barra, tiempos y cumplimiento. Devuelve la fila siguiente libre. */
function tablaRanking(hoja: Hoja, fila: number, columnaNombre: string, filas: FilaRanking[], limite = 50): number {
  encabezadoTabla(hoja, fila, [
    '#',
    columnaNombre,
    'Solicitudes',
    '% del total',
    'Proporción',
    'Resueltas',
    'Vencidas',
    'Horas promedio de solución',
    'Cumplimiento de ANS',
    'Satisfacción (1 a 5)',
  ]);
  const visibles = filas.slice(0, limite);
  const maximo = Math.max(1, ...visibles.map((f) => f.total));
  visibles.forEach((datos, indice) => {
    const numero = fila + 1 + indice;
    const valores: (string | number | null)[] = [
      indice + 1,
      datos.nombre,
      datos.total,
      datos.porcentaje,
      barra(datos.total, maximo),
      datos.resueltas,
      datos.vencidas,
      datos.horasPromedio,
      datos.cumplimientoAns,
      datos.satisfaccion,
    ];
    valores.forEach((valor, columna) => {
      const celda = hoja.getCell(numero, columna + 1);
      celda.value = valor ?? '—';
      celda.font = fuente({ size: 10.5, bold: columna === 1 && indice === 0 });
      celda.border = LINEA;
      celda.alignment = { vertical: 'middle', horizontal: columna === 1 ? 'left' : columna === 4 ? 'left' : 'center' };
      if (indice % 2 === 1) celda.fill = relleno(C.grisBanda);
    });
    hoja.getCell(numero, 4).numFmt = '0.0%';
    hoja.getCell(numero, 8).numFmt = '0.0';
    hoja.getCell(numero, 9).numFmt = '0%';
    hoja.getCell(numero, 10).numFmt = '0.0';
    hoja.getCell(numero, 5).font = fuente({ size: 10, color: { argb: C.teal } });
    if (datos.vencidas > 0) {
      const celda = hoja.getCell(numero, 7);
      celda.font = fuente({ size: 10.5, bold: true, color: { argb: C.rojo } });
      celda.fill = relleno(C.rojoFondo);
    }
    const semaforo = colorSemaforoAns(datos.cumplimientoAns);
    if (semaforo) {
      const celda = hoja.getCell(numero, 9);
      celda.font = fuente({ size: 10.5, bold: true, color: { argb: semaforo.texto } });
      celda.fill = relleno(semaforo.fondo);
    }
  });
  if (filas.length > limite) {
    const nota = hoja.getCell(fila + 1 + visibles.length, 2);
    nota.value = `Se muestran las ${limite} primeras de ${filas.length}. El detalle completo está en la hoja «Solicitudes».`;
    nota.font = fuente({ size: 9.5, italic: true, color: { argb: C.gris } });
    return fila + visibles.length + 3;
  }
  return fila + visibles.length + 2;
}

function hojaRanking(
  libro: ExcelJS.Workbook,
  logoId: number | null,
  datos: DatosInforme,
  nombre: string,
  titulo: string,
  explicacion: string,
  bloques: { titulo: string; columna: string; filas: FilaRanking[]; limite?: number }[],
) {
  const hoja = nuevaHoja(libro, nombre, COLUMNAS_RANKING);
  cabecera(
    hoja,
    libro,
    logoId,
    titulo,
    `${explicacion}\nPeriodo: ${textoPeriodo(datos.desde, datos.hasta, datos.solicitudes)}`,
    COLUMNAS_RANKING.length,
  );
  let fila = 7;
  for (const bloque of bloques) {
    tituloSeccion(hoja, fila, bloque.titulo, COLUMNAS_RANKING.length, `${bloque.filas.length} en total`);
    fila = tablaRanking(hoja, fila + 1, bloque.columna, bloque.filas, bloque.limite) + 1;
  }
  if (bloques.every((b) => b.filas.length === 0)) {
    hoja.getCell(8, 1).value = 'No hay datos en el periodo elegido.';
    hoja.getCell(8, 1).font = fuente({ italic: true, color: { argb: C.gris } });
  }
  return hoja;
}

type Tarjeta = {
  etiqueta: string;
  valor: number | string;
  formato?: string;
  nota: string;
  tono?: 'normal' | 'verde' | 'ambar' | 'rojo';
};

function dibujarTarjeta(hoja: Hoja, filaInicial: number, columnaInicial: number, tarjeta: Tarjeta) {
  const columnaFinal = columnaInicial + 2;
  const gap: Partial<ExcelJS.Borders> = {
    top: { style: 'thick', color: { argb: C.blanco } },
    bottom: { style: 'thick', color: { argb: C.blanco } },
    left: { style: 'thick', color: { argb: C.blanco } },
    right: { style: 'thick', color: { argb: C.blanco } },
  };
  const tonos = {
    normal: { fondo: C.tealClaro, texto: C.tealOscuro },
    verde: { fondo: C.verdeFondo, texto: C.verde },
    ambar: { fondo: C.ambarFondo, texto: C.ambar },
    rojo: { fondo: C.rojoFondo, texto: C.rojo },
  } as const;
  const tono = tonos[tarjeta.tono ?? 'normal'];
  const filas = [
    {
      fila: filaInicial,
      valor: tarjeta.etiqueta.toUpperCase(),
      fuente: fuente({ size: 9, bold: true, color: { argb: C.gris } }),
      alto: 20,
      vertical: 'bottom' as const,
    },
    {
      fila: filaInicial + 1,
      valor: tarjeta.valor,
      fuente: fuente({ size: 26, bold: true, color: { argb: tono.texto } }),
      alto: 40,
      vertical: 'middle' as const,
    },
    {
      fila: filaInicial + 2,
      valor: tarjeta.nota,
      fuente: fuente({ size: 9, color: { argb: C.gris } }),
      alto: 20,
      vertical: 'top' as const,
    },
  ];
  for (const parte of filas) {
    hoja.mergeCells(parte.fila, columnaInicial, parte.fila, columnaFinal);
    const celda = hoja.getCell(parte.fila, columnaInicial);
    celda.value = parte.valor;
    celda.font = parte.fuente;
    celda.fill = relleno(tono.fondo);
    celda.alignment = { horizontal: 'center', vertical: parte.vertical, wrapText: true };
    celda.border = gap;
    if (parte.fila === filaInicial + 1 && tarjeta.formato) celda.numFmt = tarjeta.formato;
    hoja.getRow(parte.fila).height = parte.alto;
  }
}

function hojaResumen(libro: ExcelJS.Workbook, logoId: number | null, datos: DatosInforme) {
  const anchos = Array.from({ length: 12 }, () => 13.5);
  const hoja = nuevaHoja(libro, 'Resumen', anchos);
  const general = resumenGeneral(datos.solicitudes);
  const periodo = textoPeriodo(datos.desde, datos.hasta, datos.solicitudes);
  cabecera(
    hoja,
    libro,
    logoId,
    'Informe de servicio · Mesa de Ayuda TI',
    `${datos.empresa}\nPeriodo: ${periodo}   ·   Generado el ${fechaCorta(datos.generadoEn)} por ${datos.generadoPor}`,
    12,
  );

  const ans = general.cumplimientoAns;
  const tarjetas: Tarjeta[] = [
    { etiqueta: 'Solicitudes recibidas', valor: general.total, nota: 'en el periodo' },
    { etiqueta: 'Correctivos', valor: general.correctivos, nota: 'algo falló o se pidió ayuda' },
    { etiqueta: 'Preventivos', valor: general.preventivos, nota: 'mantenimientos como solicitud' },
    { etiqueta: 'Siguen abiertas', valor: general.abiertas, nota: 'aún sin resolver' },
    { etiqueta: 'Resueltas', valor: general.resueltas, nota: 'solucionadas o cerradas' },
    {
      etiqueta: 'Vencidas',
      valor: general.vencidas,
      nota: 'pasó la fecha límite',
      tono: general.vencidas > 0 ? 'rojo' : 'verde',
    },
    {
      etiqueta: 'Cumplimiento de ANS',
      valor: ans === null ? '—' : ans,
      formato: '0%',
      nota: 'resueltas dentro del plazo',
      tono: ans === null ? 'normal' : ans >= 0.9 ? 'verde' : ans >= 0.7 ? 'ambar' : 'rojo',
    },
    {
      etiqueta: 'Horas promedio de solución',
      valor: general.horasPromedio === null ? '—' : Number(general.horasPromedio.toFixed(1)),
      formato: '0.0',
      nota: 'desde que se pidió',
    },
    {
      etiqueta: 'Satisfacción',
      valor: general.satisfaccion === null ? '—' : Number(general.satisfaccion.toFixed(1)),
      formato: '0.0',
      nota: `de 5 · ${general.calificadas} calificación${general.calificadas === 1 ? '' : 'es'}`,
    },
    { etiqueta: 'Pasaron a N2 o N3', valor: general.escaladas, nota: 'necesitaron más experiencia' },
  ];
  const preventivo = resumenPreventivo(datos.ordenes, datos.nombreEstadoOrden);
  tarjetas.push(
    { etiqueta: 'Órdenes preventivas', valor: preventivo.total, nota: 'programadas en el periodo' },
    {
      etiqueta: 'Cumplimiento preventivo',
      valor: preventivo.cumplimiento === null ? '—' : preventivo.cumplimiento,
      formato: '0%',
      nota: 'cerradas con acta',
      tono:
        preventivo.cumplimiento === null
          ? 'normal'
          : preventivo.cumplimiento >= 0.9
            ? 'verde'
            : preventivo.cumplimiento >= 0.7
              ? 'ambar'
              : 'rojo',
    },
  );
  tarjetas.forEach((tarjeta, indice) => {
    const bloque = Math.floor(indice / 4);
    const columna = 1 + (indice % 4) * 3;
    dibujarTarjeta(hoja, 7 + bloque * 4, columna, tarjeta);
  });
  for (let bloque = 0; bloque < 3; bloque += 1) hoja.getRow(10 + bloque * 4).height = 8;

  const categorias = ranking(datos.solicitudes, (s) => s.categoria ?? 'Sin categoría');
  const areas = ranking(datos.solicitudes, (s) => s.area ?? 'Sin área');
  const equipos = ranking(datos.solicitudes, (s) => etiquetaEquipo(s));
  const sedes = ranking(datos.solicitudes, (s) => s.sede ?? 'Sin sede');
  const meses = porMes(datos.solicitudes);
  const dias = porDiaSemana(datos.solicitudes);

  let fila = 20;
  tituloSeccion(hoja, fila, 'Lo más importante, en palabras', 12);
  fila += 1;
  for (const frase of conclusiones(datos.solicitudes, { categorias, areas, equipos, sedes }, meses, dias)) {
    hoja.mergeCells(fila, 1, fila, 12);
    const celda = hoja.getCell(fila, 1);
    celda.value = `▸  ${frase}`;
    celda.font = fuente({ size: 11 });
    celda.alignment = { vertical: 'middle', wrapText: true, indent: 1 };
    hoja.getRow(fila).height = 21;
    fila += 1;
  }
  fila += 1;

  const top = (titulo: string, columna: string, filas: FilaRanking[]) => {
    tituloSeccion(hoja, fila, titulo, 12, 'las 5 con más solicitudes');
    fila += 1;
    hoja.getRow(fila).height = 24;
    const encabezados: [number, number, string][] = [
      [1, 1, '#'],
      [2, 5, columna],
      [6, 6, 'Solicitudes'],
      [7, 7, '% del total'],
      [8, 12, 'Proporción'],
    ];
    for (const [desde, hasta, texto] of encabezados) {
      if (hasta > desde) hoja.mergeCells(fila, desde, fila, hasta);
      const celda = hoja.getCell(fila, desde);
      celda.value = texto;
      celda.fill = relleno(C.teal);
      celda.font = fuente({ bold: true, color: { argb: C.blanco }, size: 10.5 });
      celda.alignment = { vertical: 'middle', horizontal: 'center' };
    }
    fila += 1;
    const visibles = filas.slice(0, 5);
    const maximo = Math.max(1, ...visibles.map((f) => f.total));
    if (visibles.length === 0) {
      hoja.getCell(fila, 2).value = 'Sin datos en el periodo.';
      hoja.getCell(fila, 2).font = fuente({ italic: true, color: { argb: C.gris } });
      fila += 1;
    }
    visibles.forEach((datosFila, indice) => {
      hoja.mergeCells(fila, 2, fila, 5);
      hoja.mergeCells(fila, 8, fila, 12);
      const valores: [number, string | number][] = [
        [1, indice + 1],
        [2, datosFila.nombre],
        [6, datosFila.total],
        [7, datosFila.porcentaje],
        [8, barra(datosFila.total, maximo, 34)],
      ];
      for (let columna = 1; columna <= 12; columna += 1) {
        hoja.getCell(fila, columna).border = LINEA;
        if (indice % 2 === 1) hoja.getCell(fila, columna).fill = relleno(C.grisBanda);
      }
      for (const [columna, valor] of valores) {
        const celda = hoja.getCell(fila, columna);
        celda.value = valor;
        celda.font = fuente({
          size: 10.5,
          bold: indice === 0 && columna === 2,
          color: { argb: columna === 8 ? C.teal : C.tinta },
        });
        celda.alignment = { vertical: 'middle', horizontal: columna === 2 || columna === 8 ? 'left' : 'center' };
      }
      hoja.getCell(fila, 7).numFmt = '0.0%';
      hoja.getRow(fila).height = 20;
      fila += 1;
    });
    fila += 1;
  };
  top('Categorías más solicitadas', 'Categoría', categorias);
  top('Áreas que más solicitan', 'Área', areas);
  top(
    'Equipos con más casos',
    'Equipo',
    equipos.filter((f) => f.nombre !== 'Sin equipo'),
  );
  top('Sedes con más solicitudes', 'Sede', sedes);

  hoja.views = [{ showGridLines: false, state: 'frozen', ySplit: 6 }];
  hoja.pageSetup.printArea = `A1:L${fila}`;
}

function hojaSolicitudes(libro: ExcelJS.Workbook, logoId: number | null, datos: DatosInforme) {
  const columnas: {
    titulo: string;
    ancho: number;
    valor: (s: Solicitud) => string | number | Date | null;
    formato?: string;
    centro?: boolean;
  }[] = [
    { titulo: 'Número', ancho: 13, valor: (s) => s.numero },
    {
      titulo: 'Fecha y hora de creación',
      ancho: 18,
      valor: (s) => aHoraColombia(s.fechaCreacion),
      formato: 'dd/mm/yyyy hh:mm',
    },
    { titulo: 'Año', ancho: 7, valor: (s) => s.anio, centro: true },
    { titulo: 'Mes', ancho: 12, valor: (s) => MESES[s.mes - 1] },
    { titulo: 'Día de la semana', ancho: 12, valor: (s) => DIAS[s.diaSemana] },
    { titulo: 'Tipo', ancho: 12, valor: (s) => (s.tipo === 'PREVENTIVO' ? 'Preventivo' : 'Correctivo'), centro: true },
    {
      titulo: 'Canal',
      ancho: 11,
      valor: (s) => ({ WEB: 'Web', WHATSAPP: 'WhatsApp', CORREO: 'Correo' })[s.canal] ?? s.canal,
      centro: true,
    },
    { titulo: 'Categoría', ancho: 22, valor: (s) => s.categoria ?? 'Sin categoría' },
    { titulo: 'Subcategoría', ancho: 22, valor: (s) => s.subcategoria ?? '' },
    { titulo: 'Prioridad', ancho: 13, valor: (s) => s.prioridad ?? '', centro: true },
    { titulo: 'Nivel', ancho: 8, valor: (s) => s.nivel, centro: true },
    { titulo: 'Estado', ancho: 36, valor: (s) => datos.nombreEstado(s.estado) },
    { titulo: 'Situación', ancho: 12, valor: (s) => s.situacion, centro: true },
    { titulo: 'Solicitante', ancho: 26, valor: (s) => s.solicitante },
    { titulo: 'Área', ancho: 22, valor: (s) => s.area ?? 'Sin área' },
    { titulo: 'Sede', ancho: 18, valor: (s) => s.sede ?? '' },
    { titulo: 'Ubicación', ancho: 20, valor: (s) => s.ubicacion ?? '' },
    { titulo: 'Equipo', ancho: 30, valor: (s) => etiquetaEquipo(s) },
    { titulo: 'Responsable', ancho: 26, valor: (s) => s.responsable ?? 'Sin asignar' },
    {
      titulo: 'Fecha límite de solución',
      ancho: 18,
      valor: (s) => (s.fechaObjetivoSolucion ? aHoraColombia(s.fechaObjetivoSolucion) : null),
      formato: 'dd/mm/yyyy hh:mm',
    },
    {
      titulo: 'Fecha de resolución',
      ancho: 18,
      valor: (s) => (s.fechaResolucion ? aHoraColombia(s.fechaResolucion) : null),
      formato: 'dd/mm/yyyy hh:mm',
    },
    {
      titulo: 'Fecha de cierre',
      ancho: 18,
      valor: (s) => (s.fechaCierre ? aHoraColombia(s.fechaCierre) : null),
      formato: 'dd/mm/yyyy hh:mm',
    },
    {
      titulo: 'Horas de solución',
      ancho: 12,
      valor: (s) => (s.horasSolucion === null ? null : Number(s.horasSolucion.toFixed(1))),
      formato: '0.0',
      centro: true,
    },
    {
      titulo: 'Cumplió el plazo (ANS)',
      ancho: 13,
      valor: (s) => (s.cumplioAns === null ? '' : s.cumplioAns ? 'Sí' : 'No'),
      centro: true,
    },
    { titulo: 'Calificación (1 a 5)', ancho: 12, valor: (s) => s.calificacion, centro: true },
    { titulo: 'Veces que se escaló', ancho: 11, valor: (s) => s.escalamientos, centro: true },
    { titulo: 'Título', ancho: 42, valor: (s) => s.titulo },
    { titulo: 'Descripción', ancho: 60, valor: (s) => s.descripcion },
    { titulo: 'Solución aplicada', ancho: 60, valor: (s) => s.solucion ?? '' },
  ];
  const hoja = nuevaHoja(
    libro,
    'Solicitudes',
    columnas.map((c) => c.ancho),
  );
  const filtradas = datos.solicitudes.slice(0, MAX_FILAS_DETALLE);
  cabecera(
    hoja,
    libro,
    logoId,
    'Detalle de solicitudes',
    `Una fila por solicitud, con toda su información. Usa las flechas de los encabezados para filtrar y ordenar.\nPeriodo: ${textoPeriodo(datos.desde, datos.hasta, datos.solicitudes)}   ·   ${filtradas.length} solicitud${filtradas.length === 1 ? '' : 'es'}${datos.solicitudes.length > filtradas.length ? ` (de ${datos.solicitudes.length}; se muestran las ${MAX_FILAS_DETALLE} más recientes)` : ''}`,
    Math.min(columnas.length, 12),
  );
  for (let columna = 13; columna <= columnas.length; columna += 1) hoja.getCell(5, columna).fill = relleno(C.lima);
  hoja.pageSetup.fitToWidth = 2;
  const filaEncabezado = 7;
  encabezadoTabla(
    hoja,
    filaEncabezado,
    columnas.map((c) => c.titulo),
  );
  const colSituacion = columnas.findIndex((c) => c.titulo === 'Situación') + 1;
  const colAns = columnas.findIndex((c) => c.titulo === 'Cumplió el plazo (ANS)') + 1;
  filtradas.forEach((solicitud, indice) => {
    const fila = hoja.getRow(filaEncabezado + 1 + indice);
    columnas.forEach((columna, posicion) => {
      const celda = fila.getCell(posicion + 1);
      celda.value = columna.valor(solicitud);
      celda.font = fuente({ size: 10 });
      celda.alignment = { vertical: 'middle', horizontal: columna.centro ? 'center' : 'left' };
      if (columna.formato) celda.numFmt = columna.formato;
    });
    const celdaSituacion = fila.getCell(colSituacion);
    const verde = solicitud.situacion === 'Cerrada' || solicitud.situacion === 'Resuelta';
    const rojo = solicitud.situacion === 'Vencida';
    celdaSituacion.font = fuente({ size: 10, bold: true, color: { argb: verde ? C.verde : rojo ? C.rojo : C.gris } });
    celdaSituacion.fill = relleno(verde ? C.verdeFondo : rojo ? C.rojoFondo : C.neutroFondo);
    if (solicitud.cumplioAns !== null) {
      const celdaAns = fila.getCell(colAns);
      celdaAns.font = fuente({ size: 10, bold: true, color: { argb: solicitud.cumplioAns ? C.verde : C.rojo } });
      celdaAns.fill = relleno(solicitud.cumplioAns ? C.verdeFondo : C.rojoFondo);
    }
  });
  const ultima = filaEncabezado + Math.max(1, filtradas.length);
  hoja.autoFilter = { from: { row: filaEncabezado, column: 1 }, to: { row: filaEncabezado, column: columnas.length } };
  hoja.views = [{ showGridLines: false, state: 'frozen', xSplit: 1, ySplit: filaEncabezado }];
  hoja.pageSetup.printTitlesRow = `${filaEncabezado}:${filaEncabezado}`;
  // Rayas y línea fina viven en una regla (no en cada celda): el archivo pesa menos y se ven bien al filtrar.
  hoja.addConditionalFormatting({
    ref: `A${filaEncabezado + 1}:${hoja.getColumn(columnas.length).letter}${ultima}`,
    rules: [
      {
        type: 'expression',
        priority: 1,
        formulae: [`$A${filaEncabezado + 1}<>""`],
        style: { border: { bottom: { style: 'thin', color: { argb: C.grisLinea } } } },
      },
      {
        type: 'expression',
        priority: 2,
        formulae: [`AND($A${filaEncabezado + 1}<>"",MOD(ROW(),2)=0)`],
        style: { fill: { type: 'pattern', pattern: 'solid', bgColor: { argb: C.grisBanda } } },
      },
    ],
  });
  if (filtradas.length === 0) {
    hoja.getCell(filaEncabezado + 1, 1).value = 'No hay solicitudes en el periodo elegido.';
    hoja.getCell(filaEncabezado + 1, 1).font = fuente({ italic: true, color: { argb: C.gris } });
  }
}

function hojaTiempo(libro: ExcelJS.Workbook, logoId: number | null, datos: DatosInforme) {
  const anchos = [24, 13, 13, 13, 40];
  const hoja = nuevaHoja(libro, 'Por mes y día', anchos);
  cabecera(
    hoja,
    libro,
    logoId,
    'Cuándo se solicita',
    `Para ver en qué meses y días hay más trabajo.\nPeriodo: ${textoPeriodo(datos.desde, datos.hasta, datos.solicitudes)}`,
    anchos.length,
  );
  const meses = porMes(datos.solicitudes);
  let fila = 7;
  tituloSeccion(hoja, fila, 'Solicitudes por mes', anchos.length);
  fila += 1;
  encabezadoTabla(hoja, fila, ['Mes', 'Total', 'Correctivos', 'Preventivos', 'Proporción']);
  const maxMes = Math.max(1, ...meses.map((m) => m.total));
  const mayorMes = Math.max(0, ...meses.map((m) => m.total));
  meses.forEach((mes, indice) => {
    fila += 1;
    [mes.etiqueta, mes.total, mes.correctivos, mes.preventivos, barra(mes.total, maxMes, 34)].forEach(
      (valor, columna) => {
        const celda = hoja.getCell(fila, columna + 1);
        celda.value = valor;
        celda.font = fuente({
          size: 10.5,
          color: { argb: columna === 4 ? C.teal : C.tinta },
          bold: columna === 1 && mes.total === mayorMes && mayorMes > 0,
        });
        celda.alignment = { horizontal: columna === 0 || columna === 4 ? 'left' : 'center', vertical: 'middle' };
        celda.border = LINEA;
        if (indice % 2 === 1) celda.fill = relleno(C.grisBanda);
      },
    );
  });
  if (meses.length === 0) hoja.getCell(fila + 1, 1).value = 'Sin datos en el periodo.';
  fila += 3;
  tituloSeccion(hoja, fila, 'Solicitudes por día de la semana', anchos.length);
  fila += 1;
  encabezadoTabla(hoja, fila, ['Día', 'Total', '% del total', '', 'Proporción']);
  const dias = porDiaSemana(datos.solicitudes);
  const maxDia = Math.max(1, ...dias.map((d) => d.total));
  const totalDias = datos.solicitudes.length || 1;
  dias.forEach((dia, indice) => {
    fila += 1;
    [
      dia.etiqueta[0].toUpperCase() + dia.etiqueta.slice(1),
      dia.total,
      dia.total / totalDias,
      '',
      barra(dia.total, maxDia, 34),
    ].forEach((valor, columna) => {
      const celda = hoja.getCell(fila, columna + 1);
      celda.value = valor;
      celda.font = fuente({
        size: 10.5,
        color: { argb: columna === 4 ? C.teal : C.tinta },
        bold: columna === 0 && dia.total === Math.max(...dias.map((d) => d.total)) && dia.total > 0,
      });
      celda.alignment = { horizontal: columna === 0 || columna === 4 ? 'left' : 'center', vertical: 'middle' };
      celda.border = LINEA;
      if (columna === 2) celda.numFmt = '0.0%';
      if (indice % 2 === 1) celda.fill = relleno(C.grisBanda);
    });
  });
}

function hojaPreventivo(libro: ExcelJS.Workbook, logoId: number | null, datos: DatosInforme) {
  const anchos = [14, 30, 18, 14, 30, 20, 26, 18, 20];
  const hoja = nuevaHoja(libro, 'Preventivos', anchos);
  const resumen = resumenPreventivo(datos.ordenes, datos.nombreEstadoOrden);
  cabecera(
    hoja,
    libro,
    logoId,
    'Mantenimientos preventivos',
    `Órdenes programadas en el periodo y cómo van.\nPeriodo: ${textoPeriodo(datos.desde, datos.hasta, datos.solicitudes)}`,
    anchos.length,
  );
  let fila = 7;
  tituloSeccion(hoja, fila, 'Cómo van las órdenes', anchos.length);
  fila += 1;
  encabezadoTabla(hoja, fila, ['Estado', 'Órdenes', '% del total']);
  resumen.porEstado.forEach((estado, indice) => {
    fila += 1;
    [estado.nombre, estado.total, resumen.total ? estado.total / resumen.total : 0].forEach((valor, columna) => {
      const celda = hoja.getCell(fila, columna + 1);
      celda.value = valor;
      celda.font = fuente({ size: 10.5 });
      celda.alignment = { horizontal: columna === 0 ? 'left' : 'center' };
      celda.border = LINEA;
      if (columna === 2) celda.numFmt = '0.0%';
      if (indice % 2 === 1) celda.fill = relleno(C.grisBanda);
    });
  });
  if (resumen.porEstado.length === 0) hoja.getCell(fila + 1, 1).value = 'Sin órdenes en el periodo.';
  fila += 3;
  tituloSeccion(hoja, fila, 'Por plan', anchos.length);
  fila += 1;
  encabezadoTabla(hoja, fila, ['Plan', '', 'Órdenes', 'Cerradas con acta']);
  hoja.mergeCells(fila, 1, fila, 2);
  resumen.porPlan.forEach((plan, indice) => {
    fila += 1;
    hoja.mergeCells(fila, 1, fila, 2);
    [
      [1, plan.nombre],
      [3, plan.total],
      [4, plan.cerradas],
    ].forEach(([columna, valor]) => {
      const celda = hoja.getCell(fila, columna as number);
      celda.value = valor as string | number;
      celda.font = fuente({ size: 10.5 });
      celda.alignment = { horizontal: columna === 1 ? 'left' : 'center' };
    });
    for (let columna = 1; columna <= 4; columna += 1) {
      hoja.getCell(fila, columna).border = LINEA;
      if (indice % 2 === 1) hoja.getCell(fila, columna).fill = relleno(C.grisBanda);
    }
  });
  fila += 3;
  tituloSeccion(hoja, fila, 'Detalle de las órdenes', anchos.length, `${datos.ordenes.length} en total`);
  fila += 1;
  const encabezado = fila;
  encabezadoTabla(hoja, fila, [
    'Número',
    'Plan',
    'Tipo de equipo',
    'Frecuencia',
    'Equipo',
    'Sede',
    'Técnico',
    'Fecha programada',
    'Estado',
  ]);
  datos.ordenes.forEach((orden, indice) => {
    fila += 1;
    const valores: (string | Date)[] = [
      orden.numero,
      orden.plan,
      orden.tipoEquipo,
      datos.nombreFrecuencia(orden.frecuencia),
      orden.equipo,
      orden.sede ?? '',
      orden.tecnico ?? 'Sin asignar',
      aHoraColombia(orden.fechaProgramada),
      datos.nombreEstadoOrden(orden.estado),
    ];
    valores.forEach((valor, columna) => {
      const celda = hoja.getCell(fila, columna + 1);
      celda.value = valor;
      celda.font = fuente({ size: 10 });
      celda.alignment = { vertical: 'middle', horizontal: columna === 7 ? 'center' : 'left' };
      celda.border = LINEA;
      if (columna === 7) celda.numFmt = 'dd/mm/yyyy';
      if (indice % 2 === 1) celda.fill = relleno(C.grisBanda);
    });
    const celdaEstado = hoja.getCell(fila, 9);
    const bien = orden.estado === 'CERRADA_CON_ACTA';
    const mal = orden.estado === 'VENCIDA';
    celdaEstado.font = fuente({ size: 10, bold: true, color: { argb: bien ? C.verde : mal ? C.rojo : C.gris } });
    celdaEstado.fill = relleno(bien ? C.verdeFondo : mal ? C.rojoFondo : C.neutroFondo);
  });
  if (datos.ordenes.length > 0) {
    hoja.autoFilter = {
      from: { row: encabezado, column: 1 },
      to: { row: encabezado + datos.ordenes.length, column: 9 },
    };
  }
}

function hojaGuia(libro: ExcelJS.Workbook, logoId: number | null, datos: DatosInforme) {
  const anchos = [26, 90];
  const hoja = nuevaHoja(libro, 'Cómo leerlo', anchos, C.gris);
  cabecera(
    hoja,
    libro,
    logoId,
    'Cómo leer este informe',
    'Qué trae cada hoja, qué significan los colores y cómo se calcula cada cifra.',
    2,
  );
  let fila = 7;
  const bloque = (
    titulo: string,
    filas: [string, string][],
    pintar?: (celda: ExcelJS.Cell, indice: number) => void,
  ) => {
    tituloSeccion(hoja, fila, titulo, 2);
    fila += 1;
    filas.forEach(([izquierda, derecha], indice) => {
      const a = hoja.getCell(fila, 1);
      const b = hoja.getCell(fila, 2);
      a.value = izquierda;
      b.value = derecha;
      a.font = fuente({ size: 10.5, bold: true });
      b.font = fuente({ size: 10.5 });
      a.alignment = { vertical: 'middle', wrapText: true, horizontal: 'left' };
      b.alignment = { vertical: 'middle', wrapText: true };
      a.border = LINEA;
      b.border = LINEA;
      pintar?.(a, indice);
      hoja.getRow(fila).height = Math.max(22, Math.ceil(derecha.length / 95) * 17 + 6);
      fila += 1;
    });
    fila += 1;
  };
  bloque('Las hojas', [
    ['Resumen', 'Las cifras principales y lo que más se pidió, en una sola mirada.'],
    [
      'Solicitudes',
      'Todas las solicitudes, una por fila, con todos sus datos. Se puede filtrar y ordenar; sirve para hacer tablas dinámicas.',
    ],
    ['Categorías', 'Qué tipo de problemas son los más frecuentes (y sus subcategorías).'],
    ['Áreas y sedes', 'Qué áreas y sedes piden más ayuda.'],
    ['Equipos', 'Los equipos con más casos, para decidir cuáles revisar o cambiar.'],
    ['Técnicos', 'Cuánto atendió cada técnico y qué tan rápido.'],
    ['Distribución', 'Reparto por nivel, prioridad, canal, tipo y estado.'],
    ['Por mes y día', 'En qué meses y días de la semana hay más trabajo.'],
    ['Preventivos', 'Las órdenes de mantenimiento preventivo y su cumplimiento.'],
  ]);
  const muestras: Record<number, { fondo: string; texto: string }> = {
    0: { fondo: C.tealClaro, texto: C.tealOscuro },
    1: { fondo: C.verdeFondo, texto: C.verde },
    2: { fondo: C.ambarFondo, texto: C.ambar },
    3: { fondo: C.rojoFondo, texto: C.rojo },
    4: { fondo: C.neutroFondo, texto: C.gris },
    5: { fondo: C.lima, texto: C.tinta },
  };
  bloque(
    'Los colores',
    [
      [
        'Verde azulado (logo SIS)',
        'Estructura: títulos, encabezados y cifras principales. No significa bueno ni malo.',
      ],
      ['Verde', 'Va bien: resuelta o cerrada, plazo cumplido, cumplimiento de 90 % o más.'],
      ['Ámbar', 'Por mejorar: cumplimiento entre 70 % y 89 %.'],
      ['Rojo', 'Hay que mirarlo: vencida, plazo no cumplido, cumplimiento menor de 70 %.'],
      ['Gris', 'Apoyo: sigue abierta (todavía dentro del plazo), notas y datos secundarios.'],
      ['Línea lima (logo SIS)', 'Solo decoración, debajo del título de cada hoja.'],
    ],
    (celda, indice) => {
      const muestra = muestras[indice];
      celda.fill = relleno(muestra.fondo);
      celda.font = fuente({ size: 10.5, bold: true, color: { argb: muestra.texto } });
    },
  );
  bloque('Cómo se calcula', [
    [
      'Situación',
      'Cerrada: el caso ya terminó. Resuelta: ya tiene solución y espera la confirmación de quien lo pidió. Vencida: sigue sin resolver y ya pasó la fecha límite. Abierta: sigue sin resolver, todavía dentro del plazo.',
    ],
    [
      'Horas de solución',
      'Desde que se creó el caso hasta que se resolvió (o cerró). Incluye noches y fines de semana: son horas corridas, no horas de trabajo.',
    ],
    [
      'ANS (plazo)',
      'Es el tiempo máximo para solucionar según la prioridad del caso. «Cumplió» = se resolvió antes de esa fecha límite. Los descartados y cancelados no cuentan.',
    ],
    [
      'Satisfacción',
      'Promedio de las calificaciones de 1 a 5 que dan los solicitantes al confirmar la solución. Solo cuentan los casos calificados.',
    ],
    ['Proporción', 'La barra más larga es la que más solicitudes tiene; las demás se comparan con ella.'],
    ['Fechas', 'Todas están en hora de Colombia.'],
    [
      'Foto del momento',
      `Este informe es una foto tomada el ${fechaCorta(datos.generadoEn)}. Si cambia algo en el sistema, hay que descargar uno nuevo.`,
    ],
  ]);
}

/** Arma el libro completo y lo entrega listo para descargar. */
export async function construirInformeExcel(datos: DatosInforme): Promise<Buffer> {
  const libro = new ExcelJS.Workbook();
  libro.creator = 'SIS · Mesa de Ayuda TI';
  libro.title = 'Informe de servicio';
  libro.company = datos.empresa;
  libro.created = datos.generadoEn;
  const logoId = datos.logo
    ? libro.addImage({ buffer: datos.logo as unknown as ExcelJS.Buffer, extension: 'png' })
    : null;

  hojaResumen(libro, logoId, datos);
  hojaSolicitudes(libro, logoId, datos);

  const todas = datos.solicitudes;
  const categorias = ranking(todas, (s) => s.categoria ?? 'Sin categoría');
  const subcategorias = ranking(todas, (s) =>
    s.subcategoria
      ? `${s.categoria ?? 'Sin categoría'} › ${s.subcategoria}`
      : `${s.categoria ?? 'Sin categoría'} › (sin subcategoría)`,
  );
  hojaRanking(libro, logoId, datos, 'Categorías', 'Qué se solicita', 'De lo que más se pide a lo que menos.', [
    { titulo: 'Por categoría', columna: 'Categoría', filas: categorias },
    { titulo: 'Por subcategoría', columna: 'Categoría › Subcategoría', filas: subcategorias, limite: 40 },
  ]);
  hojaRanking(libro, logoId, datos, 'Áreas y sedes', 'Quién solicita', 'El área es la de la persona que pidió ayuda.', [
    { titulo: 'Por área', columna: 'Área', filas: ranking(todas, (s) => s.area ?? 'Sin área') },
    { titulo: 'Por sede', columna: 'Sede', filas: ranking(todas, (s) => s.sede ?? 'Sin sede') },
  ]);
  hojaRanking(
    libro,
    logoId,
    datos,
    'Equipos',
    'Equipos con más casos',
    'Los equipos que más fallan son candidatos a revisión o cambio.',
    [{ titulo: 'Por equipo', columna: 'Equipo', filas: ranking(todas, (s) => etiquetaEquipo(s)), limite: 100 }],
  );
  hojaRanking(
    libro,
    logoId,
    datos,
    'Técnicos',
    'Atención por técnico',
    'Casos que tuvo asignados cada técnico en el periodo.',
    [{ titulo: 'Por técnico', columna: 'Técnico', filas: ranking(todas, (s) => s.responsable ?? 'Sin asignar') }],
  );
  hojaRanking(
    libro,
    logoId,
    datos,
    'Distribución',
    'Cómo se reparten las solicitudes',
    'Por nivel de atención, prioridad, canal, tipo y estado.',
    [
      { titulo: 'Por nivel de atención', columna: 'Nivel', filas: ranking(todas, (s) => s.nivel) },
      { titulo: 'Por prioridad', columna: 'Prioridad', filas: ranking(todas, (s) => s.prioridad ?? 'Sin prioridad') },
      {
        titulo: 'Por canal',
        columna: 'Canal',
        filas: ranking(todas, (s) => ({ WEB: 'Web', WHATSAPP: 'WhatsApp', CORREO: 'Correo' })[s.canal] ?? s.canal),
      },
      {
        titulo: 'Por tipo',
        columna: 'Tipo',
        filas: ranking(todas, (s) => (s.tipo === 'PREVENTIVO' ? 'Preventivo' : 'Correctivo')),
      },
      { titulo: 'Por estado actual', columna: 'Estado', filas: ranking(todas, (s) => datos.nombreEstado(s.estado)) },
    ],
  );
  hojaTiempo(libro, logoId, datos);
  hojaPreventivo(libro, logoId, datos);
  hojaGuia(libro, logoId, datos);

  const salida = await libro.xlsx.writeBuffer();
  return Buffer.from(salida as ArrayBuffer);
}
