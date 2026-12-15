import { describe, expect, it } from 'vitest';
import { etiquetaEmpresa } from './empresa';

describe('empresa con la que entró', () => {
  it('muestra el código y el nombre', () => {
    expect(etiquetaEmpresa({ sedeNombre: 'Fundacion Campbell', sedeCodigo: 'C30' })).toBe('C30 - Fundacion Campbell');
  });

  it('sin código muestra solo el nombre', () => {
    expect(etiquetaEmpresa({ sedeNombre: 'SIS', sedeCodigo: null })).toBe('SIS');
    expect(etiquetaEmpresa({ sedeNombre: 'SIS' })).toBe('SIS');
  });

  it('no repite el nombre cuando el código es igual', () => {
    expect(etiquetaEmpresa({ sedeNombre: 'SIS', sedeCodigo: 'sis' })).toBe('SIS');
  });

  it('sin sesión devuelve vacío', () => {
    expect(etiquetaEmpresa(null)).toBe('');
  });
});
