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

/** «MALAMBO» → «Malambo»; si ya trae minúsculas se deja igual. */
function sedeLegible(sede: string): string {
  if (sede !== sede.toUpperCase()) return sede;
  return sede.toLowerCase().replace(/(^|\s)\S/g, (letra) => letra.toUpperCase());
}

/**
 * Empresa en la lista de «Nuevo ticket»: «CCM - Fundacion Campbell (Malambo)».
 * La sede distingue las que se llaman igual; no se pone si solo repite el nombre.
 */
export function etiquetaEmpresaConSede(empresa: {
  nombre: string;
  codigoEsculapio?: string | null;
  sedeComercial?: string | null;
}): string {
  const codigo = empresa.codigoEsculapio?.trim() ?? '';
  const nombre = empresa.nombre.trim();
  // «CVO - CVO UNIDAD…» se lee mejor sin repetir el código.
  const empiezaPorCodigo = codigo && nombre.toLowerCase().startsWith(`${codigo.toLowerCase()} `);
  const sinCodigo = empiezaPorCodigo ? nombre.slice(codigo.length).trim() : nombre;
  const texto = etiquetaEmpresa({ sedeNombre: sinCodigo, sedeCodigo: codigo });
  const sede = empresa.sedeComercial?.trim() ?? '';
  if (!sede || nombre.toLowerCase().startsWith(sede.toLowerCase())) return texto;
  return `${texto} (${sedeLegible(sede)})`;
}

/** Rol como se le muestra a la persona. */
export function etiquetaRol(persona: { rol: string; superAdmin?: boolean }): string {
  if (persona.superAdmin) return 'Super administrador';
  const etiquetas: Record<string, string> = {
    SOLICITANTE: 'Solicitante',
    TECNICO: 'Técnico',
    ADMINISTRADOR: 'Administrador',
  };
  return etiquetas[persona.rol] ?? persona.rol;
}

/** Lo que se muestra como empresa: el super administrador ve todas; los demás administradores, las suyas. */
export function empresaDeSesion(
  sesion:
    | {
        rol?: string | null;
        externa?: boolean;
        alcance?: { servidor: string; cod: string }[] | null;
        sedeNombre?: string | null;
        sedeCodigo?: string | null;
        empresaNombre?: string | null;
      }
    | null
    | undefined,
): string {
  if (sesion?.rol === 'ADMINISTRADOR' && !sesion.externa) {
    if (!sesion.alcance) return 'Todas las empresas';
    const codigos = sesion.alcance.map((fila) => fila.cod);
    // Con una sola, y si es la misma con la que entró, se conoce su nombre completo.
    if (codigos.length === 1 && codigos[0] === sesion.sedeCodigo) return etiquetaEmpresa(sesion);
    if (codigos.length === 0) return 'Sin empresas asignadas';
    return codigos.length <= 3 ? codigos.join(', ') : `${codigos.length} empresas`;
  }
  return etiquetaEmpresa(sesion);
}
