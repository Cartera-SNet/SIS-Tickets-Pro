/** Empresa con la que entró la persona: «C30 - Fundacion Campbell»; sin código, solo el nombre. */
export function etiquetaEmpresa(
  sede: { sedeNombre?: string | null; sedeCodigo?: string | null } | null | undefined,
): string {
  const nombre = sede?.sedeNombre?.trim() ?? '';
  const codigo = sede?.sedeCodigo?.trim() ?? '';
  if (!nombre) return codigo;
  if (!codigo || codigo.toLowerCase() === nombre.toLowerCase()) return nombre;
  return `${codigo} - ${nombre}`;
}

/** Lo que se muestra como empresa: el administrador ve todas, así que no se le pone una sola. */
export function empresaDeSesion(
  sesion: { rol?: string | null; sedeNombre?: string | null; sedeCodigo?: string | null } | null | undefined,
): string {
  if (sesion?.rol === 'ADMINISTRADOR') return 'Todas las empresas';
  return etiquetaEmpresa(sesion);
}
