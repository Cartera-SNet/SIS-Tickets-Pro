import { PERMISOS, PERMISOS_POR_ROL, permisosSegunOrigen } from '@sis/shared';

describe('permisos del administrador de una empresa externa', () => {
  const todos = [...PERMISOS_POR_ROL.ADMINISTRADOR];

  it('el administrador del grupo no toca lo que es de todas las empresas', () => {
    const permisos = permisosSegunOrigen(todos, false);
    for (const quitado of [
      'configuracion.editar',
      'catalogos.editar',
      'kb.aprobar',
      'externas.administrar',
      'usuarios.empresa',
    ]) {
      expect(permisos).not.toContain(quitado);
    }
    for (const suyo of [
      'usuarios.administrar',
      'areas.editar',
      'tickets.asignar',
      'tickets.cancelar',
      'reportes.globales',
      'preventivo.ejecutar',
    ]) {
      expect(permisos).toContain(suyo);
    }
  });

  it('el super administrador conserva todos menos el de «mi empresa», que es solo de las empresas externas', () => {
    expect(permisosSegunOrigen(todos, false, true)).toEqual(todos.filter((permiso) => permiso !== 'usuarios.empresa'));
  });

  it('el administrador externo administra las personas de su empresa', () => {
    expect(permisosSegunOrigen(todos, true)).toContain('usuarios.empresa');
  });

  it('el administrador externo no tiene configuración, usuarios, catálogos ni base de conocimiento', () => {
    const permisos = permisosSegunOrigen(todos, true);
    for (const quitado of [
      'configuracion.editar',
      'usuarios.administrar',
      'catalogos.editar',
      'kb.aprobar',
      'externas.administrar',
      'areas.editar',
      'reportes.globales',
    ]) {
      expect(permisos).not.toContain(quitado);
    }
    expect(permisos).toContain('tickets.asignar');
    expect(permisos).toContain('tickets.cancelar');
    expect(permisos).toContain('reportes.ver');
    expect(PERMISOS.length).toBeGreaterThan(permisos.length);
  });
});
