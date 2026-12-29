import { buscarPersona, buscarPorNombre, buscarSede, dondeResponsables, esCampoResponsable } from './coincidencias';

describe('coincidencias del inventario', () => {
  const sedes = [{ id: 's1', nombre: 'Clínica Norte', codigo: 'CN', codigoEsculapio: 'C30' }];

  it('encuentra la sede por nombre, código o «código - nombre»', () => {
    expect(buscarSede(sedes, 'clinica norte')?.id).toBe('s1');
    expect(buscarSede(sedes, 'c30')?.id).toBe('s1');
    expect(buscarSede(sedes, 'C30 - Clínica Norte')?.id).toBe('s1');
    expect(buscarSede(sedes, 'Otra')).toBeUndefined();
  });

  it('encuentra el área por nombre sin importar tildes', () => {
    expect(buscarPorNombre([{ id: 'a1', nombre: 'Facturación' }], 'facturacion')?.id).toBe('a1');
  });

  it('no adivina el responsable si hay dos personas iguales', () => {
    const personas = [
      { id: 'p1', nombre: 'Ana Ruiz', usuarioEsculapio: 'aruiz' },
      { id: 'p2', nombre: 'Ana Ruiz', correoGoogle: 'ana@x.co' },
    ];
    expect(buscarPersona(personas, 'Ana Ruiz')).toBeUndefined();
    expect(buscarPersona(personas, 'aruiz')?.id).toBe('p1');
    expect(buscarPersona(personas, 'ANA@x.co')?.id).toBe('p2');
  });

  it('reconoce la columna de responsable', () => {
    expect(esCampoResponsable({ clave: 'campo_3', etiqueta: 'Responsable del equipo' })).toBe(true);
    expect(esCampoResponsable({ clave: 'marca', etiqueta: 'Marca' })).toBe(false);
  });

  it('en una empresa externa solo responden personas de esa empresa', () => {
    expect(dondeResponsables({ id: 's1', esExterna: true })).toMatchObject({ externa: true, sedeId: 's1' });
    expect(dondeResponsables({ id: 's1', esExterna: false })).toMatchObject({ externa: false });
  });
});
