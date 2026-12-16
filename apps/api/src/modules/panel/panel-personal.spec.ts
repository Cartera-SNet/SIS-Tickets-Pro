import {
  estaVencido,
  etiquetaEquipo,
  ordenarPorUrgencia,
  resumenDeAtencion,
  venceEnVeinticuatroHoras,
} from './panel-personal';

const ahora = new Date('2026-12-11T15:00:00Z');
const en = (horas: number) => new Date(ahora.getTime() + horas * 3600e3);
const fila = (numero: string, objetivo: Date | null) => ({
  id: numero,
  numero,
  titulo: numero,
  nivel: 'N1',
  estado: 'ASIGNADO',
  fechaObjetivoSolucion: objetivo,
});

describe('panel personal', () => {
  it('distingue vencidos, por vencer en 24 horas y a tiempo', () => {
    expect(estaVencido(fila('a', en(-1)), ahora)).toBe(true);
    expect(estaVencido(fila('b', en(2)), ahora)).toBe(false);
    expect(estaVencido(fila('c', null), ahora)).toBe(false);
    expect(venceEnVeinticuatroHoras(fila('d', en(23)), ahora)).toBe(true);
    expect(venceEnVeinticuatroHoras(fila('e', en(30)), ahora)).toBe(false);
    expect(venceEnVeinticuatroHoras(fila('f', en(-1)), ahora)).toBe(false);
  });

  it('pone primero lo más urgente y deja al final lo que no tiene fecha', () => {
    const orden = ordenarPorUrgencia([
      fila('sin', null),
      fila('tarde', en(40)),
      fila('vencido', en(-3)),
      fila('hoy', en(2)),
    ]);
    expect(orden.map((item) => item.numero)).toEqual(['vencido', 'hoy', 'tarde', 'sin']);
  });

  it('cuenta los casos de una persona', () => {
    const resumen = resumenDeAtencion(
      [fila('a', en(-5)), fila('b', en(3)), fila('c', en(10)), fila('d', en(80)), fila('e', null)],
      ahora,
    );
    expect(resumen).toEqual({ total: 5, vencidos: 1, porVencer: 2 });
  });

  it('nombra el equipo por placa, serial o tipo', () => {
    expect(etiquetaEquipo({ placa: 'PC-1001', serial: 'S1', tipo: 'PC' })).toBe('PC-1001');
    expect(etiquetaEquipo({ placa: null, serial: 'S1', tipo: 'PC' })).toBe('S1');
    expect(etiquetaEquipo({ placa: null, serial: null, tipo: 'Portátil' })).toBe('Portátil');
    expect(etiquetaEquipo(null)).toBe('Equipo');
  });
});
