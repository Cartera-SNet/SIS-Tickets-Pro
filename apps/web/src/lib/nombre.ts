/**
 * Nombres de personas: cada nombre y apellido con la primera letra en mayúscula y el resto
 * en minúscula, sin importar cómo se haya escrito («ANIBAL CASTRO» → «Anibal Castro»).
 * Debe coincidir con `normalizarNombre` de `packages/shared/src/index.ts`.
 */
export function normalizarNombre(texto: string): string {
  return texto
    .normalize('NFC')
    .replace(/\s+/g, ' ')
    .trim()
    .toLocaleLowerCase('es')
    .replace(/(^|[\s'’-])(\p{L})/gu, (_parte, separador: string, letra: string) => separador + letra.toLocaleUpperCase('es'));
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
