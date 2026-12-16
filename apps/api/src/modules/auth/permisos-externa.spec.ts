import { PERMISOS, PERMISOS_POR_ROL, permisosSegunOrigen } from '@sis/shared';

describe('permisos del administrador de una empresa externa', () => {
  const todos = [...PERMISOS_POR_ROL.ADMINISTRADOR];

  it('el administrador del grupo conserva todos menos el de «mi empresa», que es solo de las empresas externas', () => {
    expect(permisosSegunOrigen(todos, false)).toEqual(todos.filter((permiso) => permiso !== 'usuarios.empresa'));
  });

  it('el administrador externo administra las personas de su empresa', () => {
    expect(permisosSegunOrigen(todos, true)).toContain('usuarios.empresa');
  });

  it('el administrador externo no tiene configuración, usuarios, catálogos, base de conocimiento ni borrar', () => {
    const permisos = permisosSegunOrigen(todos, true);
    for (const quitado of [
      'configuracion.editar',
      'usuarios.administrar',
      'catalogos.editar',
      'kb.aprobar',
      'tickets.borrar',
      'reportes.globales',
    ]) {
      expect(permisos).not.toContain(quitado);
    }
    expect(permisos).toContain('tickets.asignar');
    expect(permisos).toContain('reportes.ver');
    expect(PERMISOS.length).toBeGreaterThan(permisos.length);
  });
});
