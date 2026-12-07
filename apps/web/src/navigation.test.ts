import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { menuVisible, NAV } from './navigation';

describe('navegación y tema', () => {
  it('expone el menú de la mesa en español', () => {
    expect(NAV.map((item) => item.etiqueta)).toEqual([
      'Inicio',
      'Tickets',
      'Nuevo ticket',
      'Inventario',
      'Mant. preventivo',
      'Actas de cierre',
      'Notificaciones',
      'Base de conocimiento',
      'Reportes',
      'Configuración',
      'Manual',
    ]);
  });

  it('al solicitante le deja solicitar, seguir casos y usar el agente flotante', () => {
    const permisos = ['tickets.crear', 'tickets.ver_propios', 'tickets.calificar', 'actas.firmar'];
    expect(menuVisible(permisos).map((item) => item.etiqueta)).toEqual([
      'Inicio',
      'Tickets',
      'Nuevo ticket',
      'Notificaciones',
      'Manual',
    ]);
  });

  it('usa la paleta del tema oscuro', () => {
    const css = readFileSync(new URL('./styles.css', import.meta.url), 'utf8');
    for (const token of ['#0b141c', '#0e1821', '#182633', '#14a3a3', '#19a082', '#e6eef5']) {
      expect(css).toContain(token);
    }
  });
});
