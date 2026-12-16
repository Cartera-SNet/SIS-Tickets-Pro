import { dondeActas } from './alcance-actas';

const SEDE = '22222222-2222-4222-8222-222222222222';
const OTRA = '11111111-1111-4111-8111-111111111111';

describe('qué actas ve cada persona', () => {
  it('el administrador del grupo ve todas', () => {
    expect(dondeActas({ id: 'a', rol: 'ADMINISTRADOR', sedeId: SEDE })).toEqual({});
  });

  it('con una empresa activa, solo las de esa empresa', () => {
    expect(JSON.stringify(dondeActas({ id: 'a', rol: 'ADMINISTRADOR' }, OTRA))).toContain(OTRA);
  });

  it('una persona externa queda en su empresa aunque pida otra', () => {
    const texto = JSON.stringify(dondeActas({ id: 'e', rol: 'ADMINISTRADOR', externa: true, sedeId: SEDE }, OTRA));
    expect(texto).toContain(SEDE);
    expect(texto).not.toContain(OTRA);
  });

  it('un solicitante solo ve las suyas', () => {
    const texto = JSON.stringify(dondeActas({ id: 's1', rol: 'SOLICITANTE' }));
    expect(texto).toContain('solicitanteId');
    expect(texto).toContain('s1');
  });
});
