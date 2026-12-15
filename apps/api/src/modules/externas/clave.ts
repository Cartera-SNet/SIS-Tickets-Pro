import { randomBytes, randomInt, scrypt, timingSafeEqual } from 'node:crypto';

const LARGO_LLAVE = 32;
const COSTO = 16384;

function derivar(clave: string, sal: Buffer): Promise<Buffer> {
  return new Promise((resolver, rechazar) => {
    scrypt(clave, sal, LARGO_LLAVE, { N: COSTO }, (error, llave) => (error ? rechazar(error) : resolver(llave)));
  });
}

/** Huella de la clave (scrypt con sal propia). Nunca se guarda la clave en texto. */
export async function hashClave(clave: string): Promise<string> {
  const sal = randomBytes(16);
  const llave = await derivar(clave, sal);
  return `scrypt$${COSTO}$${sal.toString('base64')}$${llave.toString('base64')}`;
}

export async function verificarClave(clave: string, guardada: string | null): Promise<boolean> {
  if (!guardada) return false;
  const [tipo, costo, sal, llave] = guardada.split('$');
  if (tipo !== 'scrypt' || Number(costo) !== COSTO || !sal || !llave) return false;
  const esperada = Buffer.from(llave, 'base64');
  const obtenida = await derivar(clave, Buffer.from(sal, 'base64'));
  return esperada.length === obtenida.length && timingSafeEqual(esperada, obtenida);
}

/** Texto de error si la clave no sirve; nulo si está bien. */
export function errorDeClave(clave: string): string | null {
  if (clave.length < 8) return 'La clave debe tener al menos 8 caracteres.';
  if (clave.length > 100) return 'La clave es demasiado larga.';
  if (!/\p{L}/u.test(clave) || !/\d/.test(clave)) return 'La clave debe tener letras y números.';
  return null;
}

const LETRAS = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const NUMEROS = '23456789';

/** Clave temporal fácil de dictar: 10 caracteres sin letras que se confundan (0/O, 1/l/I). */
export function claveTemporal(): string {
  const piezas: string[] = [];
  for (let i = 0; i < 7; i += 1) piezas.push(LETRAS[randomInt(LETRAS.length)]!);
  for (let i = 0; i < 3; i += 1) piezas.push(NUMEROS[randomInt(NUMEROS.length)]!);
  for (let i = piezas.length - 1; i > 0; i -= 1) {
    const j = randomInt(i + 1);
    [piezas[i], piezas[j]] = [piezas[j]!, piezas[i]!];
  }
  return piezas.join('');
}

/** Los nombres de las empresas externas siempre quedan en mayúsculas y sin espacios de más. */
export function nombreEmpresaExterna(texto: string): string {
  return texto.replace(/\s+/g, ' ').trim().toLocaleUpperCase('es-CO');
}

export function correoValido(texto: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(texto);
}

/** Usuario para entrar: sin espacios, de 3 a 40 caracteres, letras, números, punto, guion o guion bajo. */
export function usuarioLocalValido(texto: string): boolean {
  return /^[A-Za-z0-9._-]{3,40}$/.test(texto);
}
