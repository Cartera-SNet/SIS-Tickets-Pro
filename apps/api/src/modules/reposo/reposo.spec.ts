import { configuracionReposo, esSonda, estaInactivo } from './reposo';

describe('modo reposo', () => {
  it('viene apagado y con 3 minutos si no se configura', () => {
    expect(configuracionReposo({})).toEqual({ activo: false, minutos: 3 });
  });

  it('se enciende con MODO_REPOSO y acepta los minutos pedidos', () => {
    expect(configuracionReposo({ MODO_REPOSO: 'true', REPOSO_MINUTOS: '5' })).toEqual({ activo: true, minutos: 5 });
    expect(configuracionReposo({ MODO_REPOSO: ' TRUE ' }).activo).toBe(true);
    expect(configuracionReposo({ MODO_REPOSO: 'false' }).activo).toBe(false);
  });

  it('ignora minutos inválidos', () => {
    for (const valor of ['abc', '0', '-2', '']) {
      expect(configuracionReposo({ MODO_REPOSO: 'true', REPOSO_MINUTOS: valor }).minutos).toBe(3);
    }
  });

  it('marca inactividad solo al cumplirse el plazo', () => {
    const base = 1_000_000;
    expect(estaInactivo(base, base + 2 * 60_000, 3)).toBe(false);
    expect(estaInactivo(base, base + 3 * 60_000, 3)).toBe(true);
    expect(estaInactivo(base, base + 10 * 60_000, 3)).toBe(true);
  });

  it('las sondas de vida no cuentan como actividad', () => {
    expect(esSonda('/health')).toBe(true);
    expect(esSonda('/api/health')).toBe(true);
    expect(esSonda('/health/ready')).toBe(false);
    expect(esSonda('/api/tickets')).toBe(false);
  });
});
