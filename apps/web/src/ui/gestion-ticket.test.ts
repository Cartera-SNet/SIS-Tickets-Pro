import { describe, expect, it } from 'vitest';
import { estaEnAtencion, gestionesPosibles, pasosDeGestion, tecnicosValidos } from './gestion-ticket';

describe('gestión del ticket', () => {
  it('solo ofrece cambios posibles', () => {
    expect(gestionesPosibles('EN_PROCESO')).toEqual(['VALIDACION']);
    expect(gestionesPosibles('ASIGNADO')).toEqual(['EN_PROCESO', 'VALIDACION']);
    expect(gestionesPosibles('PENDIENTE_DE_FIRMA')).toEqual([]);
    expect(gestionesPosibles('CANCELADO')).toEqual([]);
    expect(pasosDeGestion('ESCALADO', 'VALIDACION')).toEqual(['ASIGNADO', 'EN_PROCESO', 'VALIDACION']);
  });

  it('un ticket cerrado no está en atención', () => {
    expect(estaEnAtencion('CERRADO')).toBe(false);
    expect(estaEnAtencion('REABIERTO')).toBe(true);
  });

  it('filtra técnicos por nivel y empresa', () => {
    const lista = [
      { id: 'a', niveles: ['N1'] },
      { id: 'b', niveles: ['N2'] },
      { id: 'c', niveles: ['N1'], externa: true, sedeId: 'otra' },
    ];
    expect(tecnicosValidos(lista, 'N1', 's').map((t) => t.id)).toEqual(['a']);
  });
});
