import { HttpException, HttpStatus } from '@nestjs/common';

const FORMATO = /^(\d{4})-(\d{2})-(\d{2})$/;
const CINCO_HORAS = 5 * 60 * 60 * 1000;

function leerDia(texto: string | undefined): { anio: number; mes: number; dia: number } | null {
  if (!texto) return null;
  const partes = FORMATO.exec(texto.trim());
  const error = new HttpException('Elige las fechas del informe con el selector.', HttpStatus.BAD_REQUEST);
  if (!partes) throw error;
  const [anio, mes, dia] = [Number(partes[1]), Number(partes[2]), Number(partes[3])];
  const control = new Date(Date.UTC(anio, mes - 1, dia));
  if (control.getUTCFullYear() !== anio || control.getUTCMonth() !== mes - 1 || control.getUTCDate() !== dia)
    throw error;
  return { anio, mes, dia };
}

/**
 * Del día completo en hora de Colombia (UTC-5) al instante exacto: «desde» arranca a las 00:00 y «hasta»
 * termina a las 23:59:59 de ese día. Sin fechas, el informe cubre todo el historial.
 */
export function rangoDeFechas(desdeTexto?: string, hastaTexto?: string): { desde: Date | null; hasta: Date | null } {
  const inicio = leerDia(desdeTexto);
  const fin = leerDia(hastaTexto);
  const desde = inicio ? new Date(Date.UTC(inicio.anio, inicio.mes - 1, inicio.dia) + CINCO_HORAS) : null;
  const hasta = fin ? new Date(Date.UTC(fin.anio, fin.mes - 1, fin.dia + 1) + CINCO_HORAS - 1) : null;
  if (desde && hasta && desde.getTime() > hasta.getTime()) {
    throw new HttpException('La fecha de inicio no puede ser después de la final.', HttpStatus.BAD_REQUEST);
  }
  return { desde, hasta };
}
