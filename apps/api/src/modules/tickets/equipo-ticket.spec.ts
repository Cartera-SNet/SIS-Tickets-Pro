import { dondeEquipoDetectado, nombreDeEquipo } from './equipo-ticket';

describe('equipo del ticket', () => {
  it('busca por serial o placa dentro de la sede', () => {
    const donde = dondeEquipoDetectado('s1', 'ABC123', 'PC-01');
    expect(donde).toMatchObject({ sedeId: 's1', deletedAt: null });
    expect(donde?.OR).toHaveLength(3);
  });

  it('ignora seriales de relleno', () => {
    expect(dondeEquipoDetectado('s1', 'To be filled by O.E.M.', '')).toBeNull();
  });

  it('arma el nombre con tipo y placa', () => {
    expect(nombreDeEquipo({ tipo: 'Portátil', placa: 'P-1' })).toBe('Portátil · P-1');
  });
});
