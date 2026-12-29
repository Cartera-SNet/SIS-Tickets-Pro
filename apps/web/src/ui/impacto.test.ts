import { describe, expect, it } from 'vitest';
import { datosDeImpacto } from './impacto';

describe('impacto del ticket', () => {
  it('traduce la opción elegida a los datos de prioridad', () => {
    expect(datosDeImpacto('detenido')).toEqual({ puedeTrabajar: false, personas: 1, areaCompleta: false });
    expect(datosDeImpacto('area').areaCompleta).toBe(true);
    expect(datosDeImpacto().puedeTrabajar).toBe(true);
  });
});
