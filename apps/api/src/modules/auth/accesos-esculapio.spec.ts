import {
  empresaAsignada,
  filtrarEmpresas,
  filtrarServidores,
  servidorPermitido,
  tieneLimites,
} from './accesos-esculapio';

const A = { cod: '01', servidor: 'A' };
const B = { cod: '01', servidor: 'B' };
const B2 = { cod: '02', servidor: 'B' };

describe('accesos de Esculapio por persona', () => {
  it('sin nada asignado, todo está permitido', () => {
    const vacio = { servidores: [], empresas: [] };
    expect(tieneLimites(vacio)).toBe(false);
    expect(tieneLimites(null)).toBe(false);
    expect(filtrarEmpresas([A, B, B2], vacio)).toEqual([A, B, B2]);
    expect(filtrarServidores(['A', 'B'], null)).toEqual(['A', 'B']);
  });

  it('con servidores, solo esos y todas sus empresas', () => {
    const limites = { servidores: ['B'], empresas: [] };
    expect(filtrarServidores(['A', 'B'], limites)).toEqual(['B']);
    expect(filtrarEmpresas([A, B, B2], limites)).toEqual([B, B2]);
  });

  it('con empresas, solo esas (el mismo código en otro servidor no vale)', () => {
    const limites = { servidores: ['A', 'B'], empresas: [{ servidor: 'B', cod: '02' }] };
    expect(filtrarEmpresas([A, B, B2], limites)).toEqual([B2]);
    expect(empresaAsignada(A, limites)).toBe(false);
  });

  it('un servidor sin ninguna de sus empresas elegidas no se muestra', () => {
    const limites = { servidores: ['A', 'B'], empresas: [{ servidor: 'B', cod: '02' }] };
    expect(servidorPermitido('A', limites)).toBe(false);
    expect(filtrarServidores(['A', 'B'], limites)).toEqual(['B']);
  });
});
