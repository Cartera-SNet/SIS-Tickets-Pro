import { exigirTecnicoDeAlcance } from './tickets.service';

const grupo = { externa: false, sedeId: 'g' };
const adminUno = { externa: true, sedeId: 's1' };

describe('quién puede atender y asignar según la empresa', () => {
  it('un técnico externo solo atiende los casos de su empresa', () => {
    const tecnico = { externa: true, sedeId: 's1' };
    expect(() => exigirTecnicoDeAlcance(grupo, { sedeId: 's1' }, tecnico)).not.toThrow();
    expect(() => exigirTecnicoDeAlcance(grupo, { sedeId: 's2' }, tecnico)).toThrow(
      'solo atiende los casos de su empresa',
    );
    expect(() => exigirTecnicoDeAlcance(grupo, { sedeId: null }, tecnico)).toThrow();
  });

  it('un técnico del grupo puede atender casos de cualquier empresa', () => {
    const tecnico = { externa: false, sedeId: 'g' };
    expect(() => exigirTecnicoDeAlcance(grupo, { sedeId: 's2' }, tecnico)).not.toThrow();
  });

  it('el administrador externo solo asigna entre los técnicos de su empresa', () => {
    expect(() => exigirTecnicoDeAlcance(adminUno, { sedeId: 's1' }, { externa: true, sedeId: 's1' })).not.toThrow();
    expect(() => exigirTecnicoDeAlcance(adminUno, { sedeId: 's1' }, { externa: false, sedeId: 'g' })).toThrow(
      'técnicos de tu empresa',
    );
    expect(() => exigirTecnicoDeAlcance(adminUno, { sedeId: 's1' }, { externa: true, sedeId: 's2' })).toThrow();
  });
});
