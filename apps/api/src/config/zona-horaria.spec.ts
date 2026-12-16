import { inicioDelDia, inicioDelMes } from './zona-horaria';

describe('día y mes de Colombia', () => {
  it('a las 8 p. m. de Bogotá (01:00 UTC del día siguiente) sigue siendo el mismo día', () => {
    const ahora = new Date('2026-12-17T01:00:00Z'); // 16 de dic, 8:00 p. m. en Bogotá
    expect(inicioDelDia(ahora).toISOString()).toBe('2026-12-16T05:00:00.000Z');
  });

  it('a las 3 p. m. de Bogotá el día empezó a medianoche de Bogotá, no a las 7 p. m. del día anterior', () => {
    const ahora = new Date('2026-12-16T20:06:00Z');
    expect(inicioDelDia(ahora).toISOString()).toBe('2026-12-16T05:00:00.000Z');
  });

  it('el mes empieza el día 1 a medianoche de Bogotá', () => {
    const ahora = new Date('2026-12-31T23:30:00Z'); // 31 de dic, 6:30 p. m. en Bogotá
    expect(inicioDelMes(ahora).toISOString()).toBe('2026-12-01T05:00:00.000Z');
    expect(inicioDelMes(ahora, 1).toISOString()).toBe('2027-01-01T05:00:00.000Z');
    // 1.º de enero 02:00 UTC todavía es 31 de diciembre en Bogotá
    expect(inicioDelMes(new Date('2027-01-01T02:00:00Z')).toISOString()).toBe('2026-12-01T05:00:00.000Z');
  });
});
