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
