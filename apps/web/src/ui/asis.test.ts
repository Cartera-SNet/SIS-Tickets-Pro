import { describe, expect, it } from 'vitest';
import { enMayusculas, quienAtiende } from './asis';
import { enlaceDeNotificacion, etiquetaDeEnlace } from './notificacion-enlace';

describe('quienAtiende', () => {
  it('muestra al técnico cuando ya hay uno', () => {
    expect(quienAtiende({ responsable: 'Ana Pérez', asisEstado: 'ATENDIENDO' })).toBe('Ana Pérez');
  });
  it('muestra al Asistente de IA mientras ASIS atiende', () => {
    expect(quienAtiende({ responsable: null, asisEstado: 'ATENDIENDO' })).toBe('Asistente de IA');
  });
  it('sigue mostrando al Asistente de IA aunque ya se haya pedido un técnico', () => {
    expect(quienAtiende({ asisEstado: 'TECNICO_SOLICITADO' })).toBe('Asistente de IA');
    expect(quienAtiende({ asisEstado: 'DERIVADO' })).toBe('Asistente de IA');
  });
  it('sin ASIS y sin técnico queda sin asignar', () => {
    expect(quienAtiende({})).toBe('Aún sin asignar');
  });
});

describe('enMayusculas', () => {
  it('pasa todo a mayúsculas con tildes', () => {
    expect(enMayusculas('no abre la página ñandú')).toBe('NO ABRE LA PÁGINA ÑANDÚ');
  });
});

describe('enlaces de avisos', () => {
  const id = 'cf5decfc-0f86-4340-986e-3b00baf5a86f';
  it('el aviso de usuario nuevo lleva a Usuarios', () => {
    expect(enlaceDeNotificacion({ evento: `usuario_nuevo:${id}:${id}`, titulo: 'Nuevo usuario' })).toBe(
      '/configuracion/usuarios',
    );
  });
  it('los avisos de ticket llevan al ticket', () => {
    expect(enlaceDeNotificacion({ evento: `ticket_creado:${id}:solicitante`, titulo: 'x' })).toBe(`/tickets/${id}`);
  });
  it('los avisos de actas y preventivo no abren un ticket inexistente', () => {
    expect(enlaceDeNotificacion({ evento: `acta_cerrada:${id}:${id}`, titulo: 'Acta AC-0001 firmada' })).toBeNull();
    expect(enlaceDeNotificacion({ evento: `preventivo_proximo:${id}`, titulo: 'Preventivo' })).toBeNull();
    expect(enlaceDeNotificacion({ evento: `acta_cerrada:${id}:${id}`, enlace: `/actas/${id}` })).toBe(`/actas/${id}`);
  });
  it('la etiqueta dice qué hace el enlace', () => {
    expect(etiquetaDeEnlace(`/actas/${id}`)).toBe('Abrir acta');
    expect(etiquetaDeEnlace('/configuracion/usuarios')).toBe('Asignar rol');
    expect(etiquetaDeEnlace(`/tickets/${id}?tab=hilo`)).toBe('Abrir conversación');
    expect(etiquetaDeEnlace(`/tickets/${id}`)).toBe('Abrir ticket');
  });
});
