import { dondeConversaciones } from './alcance-conversaciones';

describe('alcance de las conversaciones de IA', () => {
  it('el solicitante solo ve las suyas', () => {
    expect(dondeConversaciones({ id: 's', rol: 'SOLICITANTE', sedeId: 'x', niveles: [] })).toMatchObject({
      usuarioId: 's',
    });
  });

  it('el técnico ve las suyas y las de sus tickets', () => {
    const filtro = dondeConversaciones({ id: 't', rol: 'TECNICO', sedeId: 'x', niveles: [] });
    expect(filtro.OR).toEqual([
      { ticketId: null, usuarioId: 't' },
      { ticket: { deletedAt: null, AND: [{ OR: [{ responsableId: 't' }, { solicitanteId: 't' }] }] } },
    ]);
  });

  it('el administrador externo solo ve las de su empresa', () => {
    const filtro = dondeConversaciones({ id: 'a', rol: 'ADMINISTRADOR', sedeId: 'x', niveles: [], externa: true });
    expect(filtro.OR).toEqual([
      { ticketId: null, usuario: { externa: true, sedeId: 'x' } },
      { ticket: { deletedAt: null, sedeId: 'x' } },
    ]);
  });
});
