// Líneas de log en JSON (`level` + `message`) para el arranque. Railway las muestra con su nivel
// en vez de pintar como error todo lo que sale por stderr.

/** Quita contraseñas de cadenas de conexión y parámetros secretos. */
export function limpiar(texto) {
  return String(texto)
    .replace(/((?:PasswordUsu|password|token|access_token|client_secret|api_key)=)[^&\s]*/gi, '$1***')
    .replace(/(postgres(?:ql)?:\/\/[^:\s/@]+:)[^@\s]+@/gi, '$1***@');
}

export function registrar(nivel, mensaje, campos = {}) {
  const linea = JSON.stringify({ level: nivel, message: limpiar(mensaje), ...campos, timestamp: new Date().toISOString() });
  process.stdout.write(`${linea}\n`);
}
