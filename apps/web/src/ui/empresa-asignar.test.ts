import { describe, expect, it } from 'vitest';
import { etiquetaEmpresa } from '../components/EmpresaAsignarModal';

describe('texto de la empresa al asignar', () => {
  it('junta código y nombre', () => {
    expect(etiquetaEmpresa({ cod: 'C30', nombre: 'Fundacion Campbell' })).toBe('C30 - Fundacion Campbell');
  });
  it('si no hay nombre, solo el código', () => {
    expect(etiquetaEmpresa({ cod: 'C30', nombre: 'C30' })).toBe('C30');
    expect(etiquetaEmpresa({ cod: 'C30', nombre: '' })).toBe('C30');
  });
});
