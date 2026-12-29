/** Correos públicos: si se permitieran, cualquier persona del mundo podría registrarse. */
export const DOMINIOS_PUBLICOS = [
  'gmail.com',
  'googlemail.com',
  'hotmail.com',
  'hotmail.es',
  'outlook.com',
  'outlook.es',
  'live.com',
  'msn.com',
  'yahoo.com',
  'yahoo.es',
  'icloud.com',
  'me.com',
  'aol.com',
  'proton.me',
  'protonmail.com',
  'gmx.com',
  'mail.com',
];

const FORMA_DOMINIO = /^(?=.{3,120}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/;

/** «@Empresa.COM » → «empresa.com». Devuelve null si no parece un dominio. */
export function normalizarDominio(texto: string): string | null {
  const limpio = texto.trim().toLowerCase().replace(/^@+/, '');
  return FORMA_DOMINIO.test(limpio) ? limpio : null;
}

export function esDominioPublico(dominio: string): boolean {
  return DOMINIOS_PUBLICOS.includes(dominio);
}

/** Dominio de un correo ya escrito en minúsculas; vacío si no tiene uno claro. */
export function dominioDeCorreo(correo: string): string {
  const partes = correo.trim().toLowerCase().split('@');
  return partes.length === 2 ? (normalizarDominio(partes[1] ?? '') ?? '') : '';
}

export type ReglaDominio = { sedeId: string | null; externa: boolean };

export type PersonaConCorreo = {
  activo: boolean;
  deletedAt: Date | null;
  externa: boolean;
  sedeId?: string | null;
  /** La empresa de la persona sigue activa. */
  sedeActiva: boolean;
} | null;

export const MENSAJES_GOOGLE = {
  sinDominio: 'Este correo no tiene acceso. Usa tu correo de la empresa.',
  desactivada: 'Tu acceso está desactivado. Habla con el administrador.',
  otraEmpresa: 'Este correo ya está registrado en otra empresa. Habla con el administrador.',
  soloExternas: 'Las empresas del grupo ingresan con su usuario de Esculapio.',
} as const;

/** Por qué una persona ya registrada no puede entrar con este correo (null = puede). */
export function motivoSinAcceso(persona: PersonaConCorreo, regla: ReglaDominio): 'desactivada' | 'otraEmpresa' | null {
  if (!persona) return null;
  if (!persona.activo || persona.deletedAt || !persona.sedeActiva) return 'desactivada';
  if (persona.externa !== regla.externa) return 'otraEmpresa';
  if (regla.sedeId && persona.sedeId !== undefined && persona.sedeId !== regla.sedeId) return 'otraEmpresa';
  return null;
}
