import { nivelesAlCambiarRol } from './niveles-por-defecto';

describe('nivelesAlCambiarRol', () => {
  it('quien pasa a técnico empieza con N1, N2 y N3', () => {
    expect(nivelesAlCambiarRol('SOLICITANTE', 'TECNICO', undefined)).toEqual(['N1', 'N2', 'N3']);
    expect(nivelesAlCambiarRol('ADMINISTRADOR', 'TECNICO', undefined)).toEqual(['N1', 'N2', 'N3']);
  });

  it('si el administrador ya mandó niveles, se respetan', () => {
    expect(nivelesAlCambiarRol('SOLICITANTE', 'TECNICO', ['N1'])).toBeNull();
  });

  it('un técnico que sigue siendo técnico no recupera niveles quitados', () => {
    expect(nivelesAlCambiarRol('TECNICO', 'TECNICO', undefined)).toBeNull();
  });

  it('otros roles no cambian niveles', () => {
    expect(nivelesAlCambiarRol('TECNICO', 'SOLICITANTE', undefined)).toBeNull();
    expect(nivelesAlCambiarRol('SOLICITANTE', undefined, undefined)).toBeNull();
  });
});
