import { describe, expect, it } from 'vitest';
import { empresaDeSesion, etiquetaRol, etiquetaEmpresa, etiquetaEmpresaConSede } from './empresa';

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
  it('a un administrador con sedes le muestra las suyas', () => {
    const base = { rol: 'ADMINISTRADOR', empresaNombre: 'Fundacion Campbell', sedeCodigo: 'CCM' };
    const sede = (cod: string) => ({ servidor: 'Campbell', cod });
    expect(empresaDeSesion({ ...base, alcance: [sede('CCM')] })).toBe('CCM - Fundacion Campbell');
    expect(empresaDeSesion({ ...base, alcance: [sede('C30')] })).toBe('C30');
    expect(empresaDeSesion({ ...base, alcance: [sede('C30'), sede('CCM')] })).toBe('C30, CCM');
    expect(empresaDeSesion({ ...base, alcance: ['A', 'B', 'C', 'D'].map(sede) })).toBe('4 empresas');
    expect(empresaDeSesion({ ...base, alcance: [] })).toBe('Sin empresas asignadas');
  });

  it('distingue al super administrador', () => {
    expect(etiquetaRol({ rol: 'ADMINISTRADOR', superAdmin: true })).toBe('Super administrador');
    expect(etiquetaRol({ rol: 'ADMINISTRADOR' })).toBe('Administrador');
  });

  it('al super administrador le muestra todas las empresas', () => {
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

describe('empresa en la lista de «Nuevo ticket»', () => {
  const etiqueta = (codigoEsculapio: string, nombre: string, sedeComercial: string | null) =>
    etiquetaEmpresaConSede({ codigoEsculapio, nombre, sedeComercial });

  it('pone la sede para distinguir las que se llaman igual', () => {
    expect(etiqueta('CCM', 'Fundacion Campbell', 'MALAMBO')).toBe('CCM - Fundacion Campbell (Malambo)');
    expect(etiqueta('C30', 'Fundacion Campbell', 'CAMPBELL')).toBe('C30 - Fundacion Campbell (Campbell)');
    expect(etiqueta('OS', 'ORTOPSALUD IPS S.A.S.', 'OrtoSalud')).toBe('OS - ORTOPSALUD IPS S.A.S. (OrtoSalud)');
  });

  it('sin sede, o si la sede repite el nombre, no agrega nada', () => {
    expect(etiqueta('ODT', 'ODONTOTRANS S.A.S', null)).toBe('ODT - ODONTOTRANS S.A.S');
    expect(etiqueta('RUCM', 'RUC MAGDALENA S.A.S', 'RUC Magdalena')).toBe('RUCM - RUC MAGDALENA S.A.S');
  });

  it('no repite el código cuando el nombre ya empieza por él', () => {
    expect(etiqueta('CVO', 'CVO UNIDAD MÉDICA', 'SEDE ORIENTE')).toBe('CVO - UNIDAD MÉDICA (Sede Oriente)');
  });
});
