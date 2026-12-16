import { describe, expect, it } from 'vitest';
import { empresaDeSesion, etiquetaEmpresa } from './empresa';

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

describe('empresaDeSesion', () => {
  it('al administrador le muestra todas las empresas', () => {
    expect(empresaDeSesion({ rol: 'ADMINISTRADOR', sedeNombre: 'Fundacion Campbell', sedeCodigo: 'C30' })).toBe(
      'Todas las empresas',
    );
  });

  it('a las demás personas les muestra su empresa', () => {
    expect(empresaDeSesion({ rol: 'TECNICO', sedeNombre: 'Fundacion Campbell', sedeCodigo: 'C30' })).toBe(
      'C30 - Fundacion Campbell',
    );
  });
});

describe('empresa elegida al ingresar', () => {
  it('muestra el código y nombre de la empresa con la que se entró, no el de la sede guardada', () => {
    expect(
      etiquetaEmpresa({
        sedeNombre: 'Fundacion Campbell',
        sedeCodigo: 'CCSO',
        empresaNombre: 'Fundacion Campbell SOLEDAD',
      }),
    ).toBe('CCSO - Fundacion Campbell SOLEDAD');
  });
  it('sin nombre de empresa usa el de la sede', () => {
    expect(etiquetaEmpresa({ sedeNombre: 'Fundacion Campbell', sedeCodigo: 'CCSO', empresaNombre: '' })).toBe(
      'CCSO - Fundacion Campbell',
    );
  });
});

describe('administrador de una empresa externa', () => {
  it('ve su empresa, no «Todas las empresas»', () => {
    expect(empresaDeSesion({ rol: 'ADMINISTRADOR', externa: true, sedeNombre: 'SALUD NET DE COLOMBIA SAS' })).toBe(
      'SALUD NET DE COLOMBIA SAS',
    );
  });
});
