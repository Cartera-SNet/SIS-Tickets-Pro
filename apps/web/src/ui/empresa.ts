/** Empresa con la que entró la persona: «C30 - Fundacion Campbell»; sin código, solo el nombre. */
export function etiquetaEmpresa(
  sede: { sedeNombre?: string | null; sedeCodigo?: string | null; empresaNombre?: string | null } | null | undefined,
): string {
  // Si la persona entró con una empresa de Esculapio, va su nombre tal como lo da el servidor.
  const nombre = sede?.empresaNombre?.trim() || sede?.sedeNombre?.trim() || '';
  const codigo = sede?.sedeCodigo?.trim() ?? '';
  if (!nombre) return codigo;
  if (!codigo || codigo.toLowerCase() === nombre.toLowerCase()) return nombre;
  return `${codigo} - ${nombre}`;
}

/** Lo que se muestra como empresa: el administrador ve todas, así que no se le pone una sola. */
export function empresaDeSesion(
  sesion:
    | {
        rol?: string | null;
        externa?: boolean;
        sedeNombre?: string | null;
        sedeCodigo?: string | null;
        empresaNombre?: string | null;
      }
    | null
    | undefined,
): string {
  // El administrador del grupo ve todas; el de una empresa externa solo la suya.
  if (sesion?.rol === 'ADMINISTRADOR' && !sesion.externa) return 'Todas las empresas';
  return etiquetaEmpresa(sesion);
}
