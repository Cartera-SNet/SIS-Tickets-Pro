import { agentePuedeCerrar, validarAsignacionPorNivel, validarEscalamiento } from './escalamiento';

describe('escalamiento', () => {
  const base = {
    nivelActual: 'N1' as const,
    nivelDestino: 'N2' as const,
    observacion: 'Detalle opcional',
    responsableId: 'luis',
    areaCompleta: false,
  };

  it('no escala sin responsable', () => {
    expect(validarEscalamiento({ ...base, responsableId: ' ' }).ok).toBe(false);
  });

  it('permite escalar con observación vacía si hay responsable', () => {
    expect(validarEscalamiento({ ...base, observacion: '' }).ok).toBe(true);
  });

  it('permite N1 a N2 y solo deja N1 a N3 si el área está detenida', () => {
    expect(validarEscalamiento(base).ok).toBe(true);
    expect(validarEscalamiento({ ...base, nivelDestino: 'N3' }).ok).toBe(false);
    expect(validarEscalamiento({ ...base, nivelDestino: 'N3', areaCompleta: true }).ok).toBe(true);
  });

  it('desde N2 solo permite escalar a N3', () => {
    expect(validarEscalamiento({ ...base, nivelActual: 'N2', nivelDestino: 'N3' }).ok).toBe(true);
    expect(validarEscalamiento({ ...base, nivelActual: 'N2', nivelDestino: 'N1' }).ok).toBe(false);
  });

  it('ya no permite devolver a un nivel inferior', () => {
    const resultado = validarEscalamiento({ ...base, nivelActual: 'N2', nivelDestino: 'N1' });
    expect(resultado.ok).toBe(false);
  });

  it('el agente no cierra un ticket que ya fue escalado', () => {
    expect(agentePuedeCerrar(true)).toBe(false);
    expect(agentePuedeCerrar(false)).toBe(true);
  });
});

describe('asignación según el nivel del técnico', () => {
  it('asigna un ticket N2 a un técnico que atiende N2', () => {
    expect(
      validarAsignacionPorNivel({ nivelTicket: 'N2', rolResponsable: 'TECNICO', nivelesResponsable: ['N1', 'N2'] }),
    ).toEqual({
      ok: true,
    });
  });

  it('no asigna un ticket N3 a un técnico que solo atiende N1 y N2', () => {
    const resultado = validarAsignacionPorNivel({
      nivelTicket: 'N3',
      rolResponsable: 'TECNICO',
      nivelesResponsable: ['N1', 'N2'],
    });
    expect(resultado.ok).toBe(false);
    expect(resultado.ok ? '' : resultado.mensaje).toContain('N3');
  });

  it('explica qué hacer cuando el técnico aún no tiene niveles', () => {
    const resultado = validarAsignacionPorNivel({
      nivelTicket: 'N1',
      rolResponsable: 'TECNICO',
      nivelesResponsable: [],
    });
    expect(resultado.ok).toBe(false);
    expect(resultado.ok ? '' : resultado.mensaje).toContain('Usuarios');
  });

  it('un caso nunca se asigna a un administrador', () => {
    const resultado = validarAsignacionPorNivel({
      nivelTicket: 'N3',
      rolResponsable: 'ADMINISTRADOR',
      nivelesResponsable: [],
    });
    expect(resultado.ok).toBe(false);
  });
});
