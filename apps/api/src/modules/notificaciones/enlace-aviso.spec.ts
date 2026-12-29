import { enlacePorClave } from './enlace-aviso';

const ID = 'cf5decfc-0f86-4340-986e-3b00baf5a86f';
const TICKET = '11111111-1111-4111-8111-111111111111';

describe('enlace de cada aviso', () => {
  it('los avisos de ticket abren el ticket y los mensajes la conversación', () => {
    expect(enlacePorClave(`asignado:${ID}:x`)).toBe(`/tickets/${ID}`);
    expect(enlacePorClave(`msg:${ID}:m`)).toBe(`/tickets/${ID}?tab=hilo`);
  });

  it('el equipo abre el acta y el solicitante su ticket', () => {
    expect(enlacePorClave(`acta_cerrada:${ID}:u`, { rol: 'TECNICO' }, TICKET)).toBe(`/actas/${ID}`);
    expect(enlacePorClave(`recordatorio_firma_4h:${ID}:u`, { rol: 'SOLICITANTE' }, TICKET)).toBe(`/tickets/${TICKET}`);
    expect(enlacePorClave(`acta_cerrada:${ID}:u`, { rol: 'SOLICITANTE' })).toBeNull();
  });

  it('el administrador externo va a su empresa', () => {
    expect(enlacePorClave(`usuario_nuevo:${ID}:u`, { rol: 'ADMINISTRADOR', externa: true })).toBe('/mi-empresa');
    expect(enlacePorClave(`usuario_nuevo:${ID}:u`, { rol: 'ADMINISTRADOR' })).toBe('/configuracion/usuarios');
  });

  it('los avisos de preventivo y casos liberados no abren tickets', () => {
    expect(enlacePorClave(`preventivo_proximo:${ID}`, { rol: 'TECNICO' })).toBe(`/preventivo/ordenes/${ID}`);
    expect(enlacePorClave(`preventivo_proximo:${ID}`, { rol: 'SOLICITANTE' })).toBeNull();
    expect(enlacePorClave(`casos_liberados:${ID}:d`)).toBe('/tickets/asignacion');
    expect(enlacePorClave('orden_vencida:OP-1:u')).toBe('/preventivo');
  });
});
