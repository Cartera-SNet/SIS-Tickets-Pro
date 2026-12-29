export const ROLES = ['SOLICITANTE', 'TECNICO', 'ADMINISTRADOR'] as const;
export type Rol = (typeof ROLES)[number];

export const ETIQUETA_ROL: Record<Rol, string> = {
  SOLICITANTE: 'Solicitante',
  TECNICO: 'Técnico',
  ADMINISTRADOR: 'Administrador',
};

export const NIVELES = ['N1', 'N2', 'N3'] as const;
export type NivelAtencion = (typeof NIVELES)[number];

/** Estados del correctivo. En base se guarda el código; en pantalla, la etiqueta. */
export const ESTADO_TICKET = {
  NUEVO: 'Nuevo',
  EN_ATENCION_N1: 'En atención N1',
  ESCALADO: 'Escalado',
  ASIGNADO: 'Asignado',
  EN_SITIO: 'En sitio',
  EN_PROCESO: 'En atención',
  ESPERANDO_USUARIO: 'Esperando usuario',
  ESPERANDO_REPUESTO: 'Esperando repuesto',
  RESUELTO: 'Solucionado, pendiente de confirmación',
  VALIDACION: 'Validación',
  CERRADO: 'Cerrado',
  PENDIENTE_DE_FIRMA: 'Pendiente de firma',
  CERRADO_CON_ACTA: 'Cerrado con acta',
  CERRADO_SIN_FIRMA: 'Cerrado sin firma',
  FIRMA_RECHAZADA: 'Firma rechazada',
  DESCARTADO: 'Descartado',
  CANCELADO: 'Cancelado',
  REABIERTO: 'Reabierto',
} as const;

export const ESTADO_ORDEN = {
  PROGRAMADA: 'Programada',
  ASIGNADA: 'Asignada',
  EN_EJECUCION: 'En ejecución',
  PENDIENTE_DE_FIRMA: 'Pendiente de firma',
  CERRADA_CON_ACTA: 'Cerrada con acta',
  REPROGRAMADA: 'Reprogramada',
  VENCIDA: 'Vencida',
} as const;

/** Estados del acta; alineados con el cierre del ticket / orden. */
export const ESTADO_ACTA = {
  PENDIENTE_DE_FIRMA: 'Pendiente de firma',
  CERRADO_CON_ACTA: 'Cerrado con acta',
  CERRADO_SIN_FIRMA: 'Cerrado sin firma',
  FIRMA_RECHAZADA: 'Firma rechazada',
} as const;

export const PERMISOS = [
  'tickets.crear',
  'tickets.ver_propios',
  'tickets.ver_sede',
  'tickets.asignar',
  'tickets.escalar',
  'tickets.resolver',
  'tickets.calificar',
  /** Cancelar un ticket en curso, con motivo: solo administradores. */
  'tickets.cancelar',
  'descartes.revisar',
  'kb.aprobar',
  'actas.firmar',
  'preventivo.ejecutar',
  'reportes.ver',
  'reportes.globales',
  'catalogos.editar',
  /** Agregar y quitar áreas (cada administrador, las de sus sedes). */
  'areas.editar',
  'usuarios.administrar',
  /** Empresas externas, sus personas y los dominios de correo permitidos. */
  'externas.administrar',
  /** Administrar las personas de la propia empresa externa (solo la tienen administradores externos). */
  'usuarios.empresa',
  'configuracion.editar',
] as const;

export type Permiso = (typeof PERMISOS)[number];

export const PERMISOS_POR_ROL: Record<Rol, readonly Permiso[]> = {
  SOLICITANTE: ['tickets.crear', 'tickets.ver_propios', 'tickets.calificar', 'actas.firmar'],
  TECNICO: ['tickets.ver_sede', 'tickets.escalar', 'tickets.resolver', 'actas.firmar', 'preventivo.ejecutar'],
  ADMINISTRADOR: [...PERMISOS],
};

/**
 * Permisos que una persona de una empresa externa nunca tiene, aunque su rol sea administrador:
 * la configuración, los usuarios, los catálogos y la base de conocimiento son del grupo.
 */
export const PERMISOS_SOLO_DEL_GRUPO: readonly Permiso[] = [
  'kb.aprobar',
  'configuracion.editar',
  'catalogos.editar',
  'areas.editar',
  'usuarios.administrar',
  'externas.administrar',
  'reportes.globales',
];

/** Lo que es igual para todas las empresas lo cambia solo el super administrador. */
export const PERMISOS_SOLO_SUPER: readonly Permiso[] = [
  'kb.aprobar',
  'configuracion.editar',
  'catalogos.editar',
  'externas.administrar',
];

/** Permisos que solo tienen las personas de una empresa externa: las del grupo usan los de «usuarios.administrar». */
export const PERMISOS_SOLO_EXTERNAS: readonly Permiso[] = ['usuarios.empresa'];

/**
 * Los permisos que de verdad le tocan a la persona según venga del grupo o de una empresa externa, y según sea o no
 * super administrador. Sin `superAdmin` se quitan los suyos: ante la duda, menos permisos.
 */
export function permisosSegunOrigen(permisos: readonly string[], externa: boolean, superAdmin = false): string[] {
  const quitar: readonly string[] = [
    ...(externa ? PERMISOS_SOLO_DEL_GRUPO : PERMISOS_SOLO_EXTERNAS),
    ...(superAdmin && !externa ? [] : PERMISOS_SOLO_SUPER),
  ];
  return permisos.filter((permiso) => !quitar.includes(permiso));
}

export function etiquetaDeEstadoTicket(codigo: keyof typeof ESTADO_TICKET): string {
  return ESTADO_TICKET[codigo];
}

/**
 * Nombres de personas: cada nombre y apellido con la primera letra en mayúscula y el resto
 * en minúscula, sin importar cómo se haya escrito («ANIBAL CASTRO» → «Anibal Castro»).
 * También se respeta lo que viene después de un guion o un apóstrofe («Ana-María», «O'Brien»).
 * Debe coincidir con `apps/web/src/lib/nombre.ts`.
 */
export function normalizarNombre(texto: string): string {
  return texto
    .normalize('NFC')
    .replace(/\s+/g, ' ')
    .trim()
    .toLocaleLowerCase('es')
    .replace(
      /(^|[\s'’-])(\p{L})/gu,
      (_parte, separador: string, letra: string) => separador + letra.toLocaleUpperCase('es'),
    );
}

/** Une nombres y apellidos en un solo nombre ya normalizado. */
export function nombreCompleto(nombres: string, apellidos: string): string {
  return normalizarNombre(`${nombres} ${apellidos}`);
}

/** Un nombre o apellido válido: solo letras, espacios, guion, apóstrofe o punto, y al menos 1 letra. */
export function esNombrePersonaValido(texto: string): boolean {
  const limpio = texto.trim();
  if (limpio.length < 1 || limpio.length > 80) {
    return false;
  }
  if (!/^[\p{L}][\p{L}\s'’.-]*$/u.test(limpio)) {
    return false;
  }
  return (limpio.match(/\p{L}/gu) ?? []).length >= 1;
}
