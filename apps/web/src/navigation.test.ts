import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { PERMISOS_POR_ROL, permisosSegunOrigen } from '@sis/shared';
import { menuVisible, NAV, rutaPermitida } from './navigation';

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
      'Mi empresa',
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

  it('cada pantalla pide el permiso de su rol, también cuando se escribe la dirección a mano', () => {
    const solicitante = ['tickets.crear', 'tickets.ver_propios', 'tickets.calificar', 'actas.firmar'];
    const tecnico = ['tickets.ver_sede', 'tickets.escalar', 'tickets.resolver', 'actas.firmar', 'preventivo.ejecutar'];
    const admin = [
      ...solicitante,
      ...tecnico,
      'tickets.asignar',
      'descartes.revisar',
      'kb.aprobar',
      'reportes.ver',
      'reportes.globales',
      'catalogos.editar',
      'usuarios.administrar',
      'configuracion.editar',
    ];
    for (const ruta of [
      '/conocimiento',
      '/tickets/asignacion',
      '/tickets/descartes',
      '/configuracion/usuarios',
      '/reportes',
    ]) {
      expect(rutaPermitida(ruta, tecnico)).toBe(false);
      expect(rutaPermitida(ruta, solicitante)).toBe(false);
      expect(rutaPermitida(ruta, admin)).toBe(true);
    }
    expect(rutaPermitida('/tickets/abc', tecnico)).toBe(true);
    expect(rutaPermitida('/manual', solicitante)).toBe(true);
  });

  it('usa la paleta del tema oscuro', () => {
    const css = readFileSync(new URL('./styles.css', import.meta.url), 'utf8');
    for (const token of ['#0b141c', '#0e1821', '#182633', '#14a3a3', '#19a082', '#e6eef5']) {
      expect(css).toContain(token);
    }
  });
});

describe('administrador del grupo que no es super', () => {
  const permisos = permisosSegunOrigen([...PERMISOS_POR_ROL.ADMINISTRADOR], false);

  it('maneja usuarios y áreas, pero no lo que es de todas las empresas', () => {
    for (const ruta of ['/configuracion', '/configuracion/usuarios', '/configuracion/catalogos', '/reportes']) {
      expect(rutaPermitida(ruta, permisos)).toBe(true);
    }
    for (const ruta of [
      '/configuracion/matriz',
      '/configuracion/agente',
      '/configuracion/plantillas',
      '/configuracion/historial',
      '/configuracion/empresas-externas',
      '/configuracion/dominios',
      '/conocimiento',
    ]) {
      expect(rutaPermitida(ruta, permisos)).toBe(false);
    }
  });

  it('el super administrador entra a todas las de configuración', () => {
    const todos = permisosSegunOrigen([...PERMISOS_POR_ROL.ADMINISTRADOR], false, true);
    for (const ruta of ['/configuracion/dominios', '/configuracion/historial', '/configuracion/matriz', '/conocimiento']) {
      expect(rutaPermitida(ruta, todos)).toBe(true);
    }
  });
});

describe('administrador de una empresa externa', () => {
  const permisos = permisosSegunOrigen([...PERMISOS_POR_ROL.ADMINISTRADOR], true);

  it('ve «Mi empresa» y el administrador del grupo no', () => {
    expect(menuVisible(permisos).map((item) => item.ruta)).toContain('/mi-empresa');
    const grupo = permisosSegunOrigen([...PERMISOS_POR_ROL.ADMINISTRADOR], false);
    expect(menuVisible(grupo).map((item) => item.ruta)).not.toContain('/mi-empresa');
    expect(rutaPermitida('/mi-empresa', grupo)).toBe(false);
  });

  it('no ve Base de conocimiento ni Configuración en el menú', () => {
    const rutas = menuVisible(permisos).map((item) => item.ruta);
    expect(rutas).not.toContain('/conocimiento');
    expect(rutas).not.toContain('/configuracion');
    expect(rutas).toContain('/tickets');
  });

  it('no entra a ninguna pantalla de configuración', () => {
    for (const ruta of ['/configuracion', '/configuracion/usuarios', '/configuracion/dominios', '/conocimiento']) {
      expect(rutaPermitida(ruta, permisos)).toBe(false);
    }
  });
});
