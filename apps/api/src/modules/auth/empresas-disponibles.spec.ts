import { leerEmpresasDisponibles } from './auth.service';

describe('empresas de Esculapio guardadas en la sesión', () => {
  it('lee la lista y completa el nombre si falta', () => {
    expect(
      leerEmpresasDisponibles([
        { servidor: 'Campbell', cod: 'C30', nombre: 'Fundacion Campbell' },
        { servidor: 'Campbell', cod: 'CCSO' },
      ]),
    ).toEqual([
      { servidor: 'Campbell', cod: 'C30', nombre: 'Fundacion Campbell' },
      { servidor: 'Campbell', cod: 'CCSO', nombre: 'CCSO' },
    ]);
  });

  it('ignora lo que no tiene la forma esperada', () => {
    expect(leerEmpresasDisponibles(null)).toEqual([]);
    expect(leerEmpresasDisponibles('x')).toEqual([]);
    expect(leerEmpresasDisponibles([null, 3, { servidor: 'A' }, { cod: ' ' }])).toEqual([]);
  });
});
