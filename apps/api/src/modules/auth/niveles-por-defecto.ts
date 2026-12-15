export const TODOS_LOS_NIVELES = ['N1', 'N2', 'N3'] as const;

/**
 * Quien pasa a ser técnico empieza con los tres niveles; el administrador puede quitarle los que no
 * correspondan. Si en la misma petición ya se enviaron niveles, se respetan esos.
 */
export function nivelesAlCambiarRol(
  rolPrevio: string | undefined,
  rolNuevo: string | undefined,
  nivelesEnviados: unknown,
): readonly string[] | null {
  if (Array.isArray(nivelesEnviados)) {
    return null;
  }
  if (rolNuevo === 'TECNICO' && rolPrevio !== 'TECNICO') {
    return TODOS_LOS_NIVELES;
  }
  return null;
}
