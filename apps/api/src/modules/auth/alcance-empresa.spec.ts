import { SEDE_INEXISTENTE, sedeDeAlcance, uuidValido } from './alcance-empresa';

const OTRA = '11111111-1111-4111-8111-111111111111';
const PROPIA = '22222222-2222-4222-8222-222222222222';

describe('empresa a la que se limita lo que ve una persona', () => {
  it('una persona externa siempre queda en su empresa, aunque pida otra', () => {
    expect(sedeDeAlcance({ externa: true, sedeId: PROPIA }, OTRA)).toBe(PROPIA);
    expect(sedeDeAlcance({ externa: true, sedeId: PROPIA })).toBe(PROPIA);
  });

  it('una persona externa sin empresa no ve nada', () => {
    expect(sedeDeAlcance({ externa: true, sedeId: null }, OTRA)).toBe(SEDE_INEXISTENTE);
  });

  it('una persona del grupo ve todo, o la empresa activa si la eligió', () => {
    expect(sedeDeAlcance({ externa: false, sedeId: PROPIA })).toBeUndefined();
    expect(sedeDeAlcance({ externa: false, sedeId: PROPIA }, OTRA)).toBe(OTRA);
  });

  it('un valor que no es un identificador se ignora', () => {
    expect(uuidValido('x; drop table')).toBeUndefined();
    expect(sedeDeAlcance({ externa: false }, 'abc')).toBeUndefined();
  });
});
