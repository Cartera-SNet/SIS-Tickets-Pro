import PDFDocument from 'pdfkit';
import { normalizarNombre } from '@sis/shared';
import QRCode from 'qrcode';
import type { BloquesActa, FilaChequeo } from './bloques';
import { ICONOS, type NombreIcono } from './iconos-acta';
import { leerLogoEmpresa, leerSimboloSis } from './logo-empresa';

const COLOR = {
  marino: '#0b2a4a',
  texto: '#10294a',
  gris: '#5b7089',
  linea: '#c9d7e6',
  fondo: '#f7fafd',
  suave: '#e5edf6',
  verde: '#5cb531',
  turquesa: '#0f8a8a',
  azul: '#14539a',
  blanco: '#ffffff',
};
const IZQ = 15;
const ANCHO = 565;
const DER = IZQ + ANCHO;
const TOPE = 806;
const BARRA = 18;
const ESPACIO = 6;

/** Franja de una tarjeta: se dibuja entera en la misma hoja. */
type Franja = { alto: number; sinLinea?: boolean; dibujar: (y: number) => void };
type Celda = { rotulo: string; valor: string; peso?: number; icono?: NombreIcono; colorIcono?: string };

const METODO: Record<string, string> = {
  DISPOSITIVO_TECNICO: 'En el equipo del técnico, con código',
  ENLACE: 'Enlace de un solo uso',
  CORREO: 'Confirmación por correo',
  SESION_WEB: 'Sesión en el sistema',
};

const DIA = new Intl.DateTimeFormat('es-CO', { timeZone: 'America/Bogota', day: '2-digit', month: '2-digit', year: 'numeric' });
const HORA = new Intl.DateTimeFormat('es-CO', { timeZone: 'America/Bogota', hour: 'numeric', minute: '2-digit', hour12: true });

function fecha(iso: string): string {
  const valor = new Date(iso);
  if (Number.isNaN(valor.getTime())) return iso;
  // Los espacios especiales de Intl no existen en la fuente del PDF.
  return `${DIA.format(valor)}  ${HORA.format(valor)}`.replace(/[  ]/g, ' ');
}

function conFechasLegibles(texto: string): string {
  return texto.replace(/\d{4}-\d{2}-\d{2}T[\d:.]+Z/g, (iso) => fecha(iso));
}

function filasChequeo(checklist: unknown[]): FilaChequeo[] {
  return checklist.filter((fila): fila is FilaChequeo => Boolean((fila as FilaChequeo)?.texto));
}

/** En preventivos las actividades llegan como "código: valor"; en ese caso se remite a la lista. */
function textoActividades(texto: string, filas: FilaChequeo[]): string {
  const soloCodigos = filas.length > 0 && filas.some((fila) => fila.itemId && texto.startsWith(`${fila.itemId}: `));
  return soloCodigos ? 'Revisión según la lista de chequeo.' : texto;
}

export async function construirPdf(entrada: {
  bloques: BloquesActa;
  firmas: { nombre: string; rol: string; metodo: string; fecha: string; imagen?: Uint8Array | null }[];
  codigo: string;
  hash: string;
  urlVerificacion: string;
}): Promise<Buffer> {
  const qr = await QRCode.toBuffer(entrada.urlVerificacion, { width: 280, margin: 0, color: { dark: '#000000', light: '#ffffff' } });
  const doc = new PDFDocument({ size: 'A4', margin: 0, bufferPages: true });
  const trozos: Buffer[] = [];
  doc.on('data', (trozo: Buffer) => trozos.push(trozo));
  const listo = new Promise<Buffer>((resolve) => {
    doc.on('end', () => resolve(Buffer.concat(trozos)));
  });

  const b = entrada.bloques;
  const preventivo = !b.identificacion.ticketId;
  const empresa = b.personas.empresa ?? b.personas.sede;
  const chequeo = filasChequeo(b.checklist);
  let y = 0;
  let seccionNumero = 0;

  const icono = (nombre: NombreIcono, x: number, arriba: number, lado: number, color: string) => {
    const escala = lado / 896;
    doc.save().translate(x - 64 * escala, arriba - 64 * escala).scale(escala);
    for (const trazo of ICONOS[nombre].trazos) doc.path(trazo).fill(color);
    doc.restore();
  };
  const letra = (fuente: 'normal' | 'negrita' | 'cursiva', talla: number, color: string) =>
    doc
      .font(fuente === 'negrita' ? 'Helvetica-Bold' : fuente === 'cursiva' ? 'Helvetica-Oblique' : 'Helvetica')
      .fontSize(talla)
      .fillColor(color);
  const linea = (x1: number, y1: number, x2: number, y2: number, color = COLOR.linea, grosor = 0.8) => {
    doc.moveTo(x1, y1).lineTo(x2, y2).lineWidth(grosor).stroke(color);
  };
  /** Texto de una sola línea que se recorta si no cabe. */
  const corto = (texto: string, x: number, arriba: number, ancho: number) => {
    doc.text(texto, x, arriba, { width: ancho, height: doc.currentLineHeight(), ellipsis: true });
  };
  const nuevaPagina = () => {
    doc.addPage();
    y = 22;
  };

  /** Parte un texto en líneas que caben en el ancho, respetando los saltos que escribió la persona. */
  const enLineas = (texto: string, ancho: number): string[] => {
    letra('normal', 9.3, COLOR.texto);
    const lineas: string[] = [];
    for (const renglon of texto.replace(/\r/g, '').split('\n')) {
      let actual = '';
      for (let palabra of renglon.split(/\s+/).filter(Boolean)) {
        const junta = actual ? `${actual} ${palabra}` : palabra;
        if (doc.widthOfString(junta) <= ancho) {
          actual = junta;
          continue;
        }
        if (actual) lineas.push(actual);
        while (doc.widthOfString(palabra) > ancho) {
          let n = palabra.length - 1;
          while (n > 1 && doc.widthOfString(palabra.slice(0, n)) > ancho) n -= 1;
          lineas.push(palabra.slice(0, n));
          palabra = palabra.slice(n);
        }
        actual = palabra;
      }
      lineas.push(actual);
    }
    return lineas;
  };

  /** Tarjeta numerada con barra azul. Si no cabe, sigue en la hoja siguiente repitiendo el título. */
  const tarjeta = (titulo: string, dibujo: NombreIcono, franjas: Franja[]) => {
    seccionNumero += 1;
    let i = 0;
    while (i < franjas.length) {
      if (y + BARRA + franjas[i].alto > TOPE) nuevaPagina();
      let fin = i;
      let alto = 0;
      while (fin < franjas.length && (fin === i || y + BARRA + alto + franjas[fin].alto <= TOPE)) {
        alto += franjas[fin].alto;
        fin += 1;
      }
      doc.roundedRect(IZQ, y, ANCHO, BARRA + alto, 6).fill(COLOR.fondo);
      doc.roundedRect(IZQ, y, ANCHO, BARRA, 5).fill(COLOR.marino);
      icono(dibujo, IZQ + 11, y + 3.5, 11, COLOR.blanco);
      letra('negrita', 9, COLOR.blanco);
      doc.text(`${seccionNumero}.  ${titulo.toUpperCase()}${i > 0 ? ' (continuación)' : ''}`, IZQ + 33, y + 5.5, { lineBreak: false });
      let arriba = y + BARRA;
      for (let k = i; k < fin; k += 1) {
        if (k > i && !franjas[k].sinLinea) linea(IZQ, arriba, DER, arriba);
        franjas[k].dibujar(arriba);
        arriba += franjas[k].alto;
      }
      doc.roundedRect(IZQ, y, ANCHO, BARRA + alto, 6).lineWidth(0.8).stroke(COLOR.linea);
      y = arriba + ESPACIO;
      i = fin;
    }
  };

  /** Fila de casillas "rótulo / valor". */
  const casillas = (celdas: Celda[]): Franja => {
    const total = celdas.reduce((suma, celda) => suma + (celda.peso ?? 1), 0);
    const anchos = celdas.map((celda) => (ANCHO * (celda.peso ?? 1)) / total);
    const libre = (i: number) => anchos[i] - 18 - (celdas[i].icono ? 18 : 0);
    letra('negrita', 9.5, COLOR.texto);
    const alto = Math.max(...celdas.map((celda, i) => doc.heightOfString(celda.valor, { width: libre(i) }))) + 18;
    return {
      alto,
      dibujar: (arriba) => {
        let x = IZQ;
        celdas.forEach((celda, i) => {
          if (i > 0) linea(x, arriba, x, arriba + alto);
          letra('normal', 6.8, COLOR.gris).text(celda.rotulo.toUpperCase(), x + 11, arriba + 4, { width: anchos[i] - 18 });
          if (celda.icono) icono(celda.icono, x + 11, arriba + 14, 11, celda.colorIcono ?? COLOR.marino);
          letra('negrita', 9.5, COLOR.texto).text(celda.valor, x + (celda.icono ? 29 : 11), arriba + 15, { width: libre(i) });
          x += anchos[i];
        });
      },
    };
  };

  const parrafo = (texto: string): Franja[] => {
    const lineas = enLineas(texto.trim() || 'Sin información', ANCHO - 24);
    return lineas.map((renglon, i) => {
      const primero = i === 0;
      return {
        alto: 11.5 + (primero ? 4 : 0) + (i === lineas.length - 1 ? 4 : 0),
        sinLinea: true,
        dibujar: (arriba) => {
          letra('normal', 9.3, COLOR.texto).text(renglon, IZQ + 11, arriba + (primero ? 6 : 2), { lineBreak: false });
        },
      };
    });
  };

  // Adorno de la esquina
  doc.polygon([537, 0], [548, 0], [595, 52], [595, 64]).fill(COLOR.turquesa);
  doc.polygon([548, 0], [595, 0], [595, 52]).fill(COLOR.verde);

  // Encabezado corporativo: logo de la empresa (Configuración → Catálogos) | título | número
  const logo = leerLogoEmpresa(empresa);
  let conLogo = false;
  if (logo) {
    try {
      doc.image(logo, 22, 12, { fit: [162, 84], align: 'center', valign: 'center' });
      conLogo = true;
    } catch {
      conLogo = false;
    }
  }
  if (!conLogo) {
    letra('negrita', 13, COLOR.marino).text(empresa, 22, 38, { width: 162, height: 52, align: 'center', ellipsis: true });
  }
  linea(194, 16, 194, 92, COLOR.marino, 1.4);
  letra('negrita', 20, COLOR.marino)
    .text('ACTA DE CIERRE', 210, 18, { lineBreak: false })
    .text('DE SERVICIO', 210, 42, { lineBreak: false });
  letra('normal', 9, COLOR.gris).text('Mesa de Ayuda TI · SIS', 210, 64, { lineBreak: false });
  letra('cursiva', 10.5, COLOR.gris).text(preventivo ? 'Mantenimiento preventivo' : 'Mantenimiento correctivo', 210, 78, { lineBreak: false });
  doc.rect(210, 92, 48, 2).fill(COLOR.verde);
  doc.roundedRect(414, 23, 166, 70, 7).fill(COLOR.suave);
  const datosActa: [NombreIcono, string, string][] = [
    ['documento', 'ACTA', b.identificacion.numero],
    ['calendario', 'VERSIÓN', String(b.identificacion.version)],
    ['etiqueta', preventivo ? 'ORDEN' : 'TICKET', b.identificacion.referencia],
  ];
  datosActa.forEach(([dibujo, nombre, valor], i) => {
    const arriba = 28 + i * 21;
    icono(dibujo, 423, arriba + 3.5, 11, COLOR.marino);
    letra('normal', 7.5, COLOR.gris).text(nombre, 440, arriba + 6, { lineBreak: false });
    doc.roundedRect(492, arriba + 1, 82, 17, 4).fill(COLOR.blanco);
    letra('negrita', 9.5, COLOR.texto);
    corto(valor, 499, arriba + 5.5, 71);
  });
  y = 101;

  tarjeta('Datos del servicio', 'edificio', [
    casillas([
      { rotulo: 'Empresa', valor: empresa },
      { rotulo: 'Sede', valor: b.personas.sede },
      { rotulo: 'Ubicación', valor: b.personas.ubicacion },
    ]),
    casillas([
      { rotulo: preventivo ? 'Jefe de área / responsable' : 'Solicitante', valor: normalizarNombre(b.personas.solicitante), icono: 'persona' },
      { rotulo: 'Técnico', valor: normalizarNombre(b.personas.tecnico ?? entrada.firmas.find((f) => f.rol === 'TECNICO')?.nombre ?? 'Sin asignar'), icono: 'persona' },
    ]),
  ]);

  const nombreEquipo = b.equipo.nombre ?? b.equipo.placa ?? 'Sin nombre';
  tarjeta('Equipo', 'equipo', [
    casillas([
      { rotulo: 'Equipo', valor: nombreEquipo },
      { rotulo: 'Placa', valor: b.equipo.placa && b.equipo.placa !== nombreEquipo ? b.equipo.placa : '—' },
      { rotulo: 'Serial', valor: b.equipo.serial ?? 'Sin serial' },
    ]),
  ]);

  tarjeta('Fechas', 'calendario', [
    casillas([
      { rotulo: 'Apertura', valor: fecha(b.fechas.apertura), icono: 'calendario' },
      { rotulo: 'Atención', valor: b.fechas.atencion ? fecha(b.fechas.atencion) : '—', icono: 'calendario' },
      {
        rotulo: 'Solución',
        valor: b.fechas.solucion ? fecha(b.fechas.solucion) : '—',
        icono: b.fechas.solucion ? 'chequeo' : 'calendario',
        colorIcono: COLOR.azul,
      },
    ]),
  ]);

  tarjeta('Diagnóstico', 'diagnostico', parrafo(b.trabajo.diagnostico));
  tarjeta('Actividades realizadas', 'chequeo', parrafo(textoActividades(b.trabajo.actividades, chequeo)));
  const operativo = /^operativo/i.test(b.trabajo.estadoFinal ?? '');
  tarjeta('Repuestos y estado final', 'lista', [
    casillas([
      { rotulo: 'Repuestos', valor: b.trabajo.repuestos || 'Ninguno', peso: 2 },
      { rotulo: 'Estado final', valor: b.trabajo.estadoFinal || '—', icono: operativo ? 'chequeo' : 'herramienta', colorIcono: operativo ? COLOR.verde : COLOR.azul },
    ]),
  ]);

  if (preventivo && chequeo.length) {
    const columna = IZQ + (ANCHO * 2) / 3;
    const filas: Franja[] = chequeo.map((fila) => {
      letra('normal', 9, COLOR.texto);
      const alto = Math.max(
        doc.heightOfString(fila.texto, { width: columna - IZQ - 22 }),
        doc.heightOfString(fila.resultado, { width: DER - columna - 22 }),
      ) + 8;
      return {
        alto,
        dibujar: (arriba) => {
          linea(columna, arriba, columna, arriba + alto);
          letra('normal', 9, COLOR.texto).text(fila.texto, IZQ + 11, arriba + 5, { width: columna - IZQ - 22 });
          letra('negrita', 9, COLOR.texto).text(fila.resultado, columna + 11, arriba + 5, { width: DER - columna - 22 });
        },
      };
    });
    tarjeta('Lista de chequeo y valores medidos', 'lista', filas);
  }

  tarjeta(preventivo ? 'Observaciones del jefe de área' : 'Observaciones del solicitante', 'mensaje', parrafo(b.observaciones || 'Sin observaciones'));
  if (b.confirmacionSolicitante) {
    tarjeta('Confirmación de la solución', 'chequeo', parrafo(conFechasLegibles(b.confirmacionSolicitante)));
  }
  if (b.evidencias?.length) {
    tarjeta('Evidencias adjuntas', 'clip', b.evidencias.map((archivo) => ({
      alto: 17,
      sinLinea: true,
      dibujar: (arriba: number) => {
        icono('imagen', IZQ + 11, arriba + 3.5, 10, COLOR.marino);
        letra('normal', 9, COLOR.texto);
        corto(archivo, IZQ + 27, arriba + 5, ANCHO - 40);
      },
    })));
  }

  // Firmas: una columna por firmante, con el trazo que dibujó en pantalla
  const mitad = ANCHO / 2;
  const filasFirma: Franja[] = [];
  for (let i = 0; i < entrada.firmas.length; i += 2) {
    const par = entrada.firmas.slice(i, i + 2);
    filasFirma.push({
      alto: 104,
      dibujar: (arriba) => {
        linea(IZQ + mitad, arriba + 8, IZQ + mitad, arriba + 96);
        par.forEach((firma, n) => {
          const x = IZQ + n * mitad;
          let dibujada = false;
          if (firma.imagen) {
            try {
              doc.image(Buffer.from(firma.imagen), x + 30, arriba + 3, { fit: [mitad - 60, 42], align: 'center', valign: 'bottom' });
              dibujada = true;
            } catch {
              dibujada = false;
            }
          }
          if (!dibujada) {
            letra('cursiva', 8, COLOR.gris).text('Firmado electrónicamente, sin trazo dibujado', x + 14, arriba + 30, { width: mitad - 28, align: 'center' });
          }
          linea(x + 14, arriba + 49, x + mitad - 14, arriba + 49, COLOR.azul, 0.9);
          const cargo = firma.rol === 'TECNICO' ? 'Técnico de soporte' : preventivo ? 'Jefe de área o delegado' : 'Solicitante';
          const datos: [string, string][] = [
            ['NOMBRE', normalizarNombre(firma.nombre)],
            ['CARGO', cargo],
            ['FECHA Y HORA', fecha(firma.fecha)],
            ['MÉTODO', METODO[firma.metodo] ?? firma.metodo],
          ];
          datos.forEach(([nombre, valor], k) => {
            const alturaFila = arriba + 55 + k * 12;
            letra('normal', 7, COLOR.gris).text(nombre, x + 14, alturaFila + 1, { lineBreak: false });
            letra(k === 0 ? 'negrita' : 'normal', 8.5, COLOR.texto);
            corto(valor, x + 96, alturaFila, mitad - 106);
          });
        });
      },
    });
  }
  if (filasFirma.length) tarjeta('Firmas', 'firma', filasFirma);

  // Cuadro de verificación, con el sello de la mesa de ayuda a la derecha
  const altoSello = 78;
  if (y + altoSello > TOPE) nuevaPagina();
  doc.save();
  doc.roundedRect(IZQ, y, ANCHO, altoSello, 8).clip();
  doc.rect(IZQ, y, ANCHO, altoSello).fill(COLOR.fondo);
  doc.polygon([DER - 150, y + altoSello], [DER - 84, y], [DER, y], [DER, y + altoSello]).fill(COLOR.verde);
  doc.polygon([DER - 143, y + altoSello], [DER - 77, y], [DER, y], [DER, y + altoSello]).fill(COLOR.turquesa);
  doc.polygon([DER - 134, y + altoSello], [DER - 68, y + 4], [DER, y + 4], [DER, y + altoSello]).fill(COLOR.marino);
  doc.restore();
  doc.roundedRect(IZQ, y, ANCHO, altoSello, 8).lineWidth(0.8).stroke(COLOR.linea);
  doc.rect(IZQ + 10, y + 7, 64, 64).fill(COLOR.blanco);
  doc.image(qr, IZQ + 12, y + 9, { width: 60, height: 60 });
  linea(IZQ + 84, y + 10, IZQ + 84, y + altoSello - 10, COLOR.verde, 1.6);
  icono('escudo', IZQ + 95, y + 11, 15, COLOR.marino);
  letra('negrita', 10.5, COLOR.texto).text(`Código de verificación: ${entrada.codigo}`, IZQ + 117, y + 14, { lineBreak: false });
  letra('cursiva', 7.5, COLOR.texto).text('Escanee el código QR para comprobar que esta acta es auténtica.', IZQ + 117, y + 30, { lineBreak: false });
  letra('normal', 6.3, COLOR.gris).text(`SHA-256: ${entrada.hash}`, IZQ + 95, y + 46, { width: 320 });
  letra('normal', 7, COLOR.texto).text('La firma dibujada en pantalla no es una firma digital certificada.', IZQ + 95, y + 62, { lineBreak: false });
  const simbolo = leerSimboloSis();
  if (simbolo) {
    try {
      doc.image(simbolo, DER - 80, y + 14, { height: 32 });
    } catch {
      // El sello sigue saliendo con las letras.
    }
  }
  letra('negrita', 20, COLOR.blanco).text('SIS', DER - 56, y + 23, { lineBreak: false });
  letra('cursiva', 6.5, COLOR.blanco).text('Soluciones que\nimpulsan tu operación', DER - 96, y + 52, { width: 90, align: 'center' });

  const paginas = doc.bufferedPageRange().count;
  for (let i = 0; i < paginas; i += 1) {
    doc.switchToPage(i);
    linea(IZQ + 4, 811, DER - 4, 811);
    doc.rect(IZQ + 6, 816, 2.5, 10).fill(COLOR.verde);
    letra('normal', 8, COLOR.texto)
      .text(`Mesa de Ayuda TI - ${b.identificacion.numero} v${b.identificacion.version}`, IZQ + 16, 818, { lineBreak: false })
      .text(`Página ${i + 1} de ${paginas}`, DER - 106, 818, { width: 100, align: 'right', lineBreak: false });
    doc.polygon([250, 842], [318, 835], [595, 835], [595, 842]).fill(COLOR.verde);
    doc.polygon([300, 842], [372, 832], [595, 832], [595, 842]).fill(COLOR.turquesa);
    doc.polygon([356, 842], [420, 830], [595, 830], [595, 842]).fill(COLOR.marino);
  }
  doc.end();
  return listo;
}
