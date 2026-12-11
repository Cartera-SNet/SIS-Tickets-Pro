import { armarChequeo } from './bloques';
import { elegirLogo, leerLogoEmpresa } from './logo-empresa';

const EMPRESAS = [
  { logo: 'sis.png', nombres: ['SIS'] },
  { logo: 'norte.png', nombres: ['Clínica del Norte S.A.S.'] },
];

describe('logo del acta según la empresa', () => {
  it('ignora tildes, mayúsculas y puntos', () => {
    expect(elegirLogo('CLINICA DEL NORTE SAS', EMPRESAS)).toBe('norte.png');
  });

  it('no pone el logo de otra empresa', () => {
    expect(elegirLogo('Hospital Central', EMPRESAS)).toBeNull();
    expect(elegirLogo('Sistemas del Valle', EMPRESAS)).toBeNull();
  });

  it('lee el logo de SIS que viene en el proyecto', () => {
    expect(leerLogoEmpresa('SIS')?.subarray(1, 4).toString()).toBe('PNG');
  });

  it('una empresa sin logo propio sale con el logo por defecto (SIS)', () => {
    const sis = leerLogoEmpresa('SIS');
    const otra = leerLogoEmpresa('Clínica Sin Logo S.A.S.');
    expect(otra?.subarray(1, 4).toString()).toBe('PNG');
    expect(otra?.equals(sis as Buffer)).toBe(true);
  });
});

describe('lista de chequeo del preventivo en el acta', () => {
  it('muestra el texto de cada revisión y el valor medido', () => {
    const plan = { items: [{ id: 'a1', texto: 'Voltaje de la UPS', unidad: 'V' }, { id: 'a2', texto: 'Limpieza' }] };
    expect(armarChequeo(plan, [{ itemId: 'a1', valor: '120' }, { itemId: 'a2', valor: 'si' }])).toEqual([
      { itemId: 'a1', texto: 'Voltaje de la UPS', resultado: '120 V' },
      { itemId: 'a2', texto: 'Limpieza', resultado: 'Sí' },
    ]);
  });
});
