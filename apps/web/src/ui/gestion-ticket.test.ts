import { describe, expect, it } from 'vitest';
import { accionDeActa, estaEnAtencion, gestionesPosibles, pasosDeGestion, tecnicosValidos } from './gestion-ticket';

describe('acta del ticket', () => {
  const ticket = { estado: 'EN_PROCESO', nivel: 'N2', responsable: { id: 'tec' } };
  const tecnico = { id: 'tec', rol: 'TECNICO' };

  it('solo la genera el técnico del caso o un administrador', () => {
    expect(accionDeActa(tecnico, ticket)).toBe('generar');
    expect(accionDeActa({ id: 'adm', rol: 'ADMINISTRADOR' }, ticket)).toBe('generar');
    expect(accionDeActa({ id: 'sol', rol: 'SOLICITANTE' }, ticket)).toBeNull();
    expect(accionDeActa(tecnico, { ...ticket, estado: 'CERRADO' })).toBeNull();
  });

  it('tras un rechazo ofrece una versión nueva', () => {
    const acta = { id: 'a', numero: 'AC-1', version: 1, estado: 'FIRMA_RECHAZADA' };
    expect(accionDeActa(tecnico, { ...ticket, acta })).toBe('nueva-version');
    expect(accionDeActa(tecnico, { ...ticket, acta: { ...acta, estado: 'PENDIENTE_DE_FIRMA' } })).toBeNull();
  });
});

describe('gestión del ticket', () => {
  it('solo ofrece cambios posibles', () => {
    expect(gestionesPosibles('EN_PROCESO')).toEqual(['VALIDACION']);
    expect(gestionesPosibles('ASIGNADO')).toEqual(['EN_PROCESO', 'VALIDACION']);
    expect(gestionesPosibles('PENDIENTE_DE_FIRMA')).toEqual([]);
    expect(gestionesPosibles('CANCELADO')).toEqual([]);
    expect(pasosDeGestion('ESCALADO', 'VALIDACION')).toEqual(['ASIGNADO', 'EN_PROCESO', 'VALIDACION']);
  });

  it('un ticket cerrado no está en atención', () => {
    expect(estaEnAtencion('CERRADO')).toBe(false);
    expect(estaEnAtencion('REABIERTO')).toBe(true);
  });

  it('filtra técnicos por nivel y empresa', () => {
    const lista = [
      { id: 'a', niveles: ['N1'] },
      { id: 'b', niveles: ['N2'] },
      { id: 'c', niveles: ['N1'], externa: true, sedeId: 'otra' },
    ];
    expect(tecnicosValidos(lista, 'N1', 's').map((t) => t.id)).toEqual(['a']);
  });
});
