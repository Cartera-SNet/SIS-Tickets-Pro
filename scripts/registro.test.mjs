import assert from 'node:assert/strict';
import test from 'node:test';
import { limpiar, registrar } from './registro.mjs';

function capturar(accion) {
  const original = process.stdout.write;
  const escrito = [];
  process.stdout.write = (texto) => {
    escrito.push(String(texto));
    return true;
  };
  try {
    accion();
  } finally {
    process.stdout.write = original;
  }
  return escrito;
}

test('escribe una línea JSON con level y message', () => {
  const [linea] = capturar(() => registrar('error', 'falló algo', { evento: 'prueba' }));
  const dato = JSON.parse(linea);
  assert.equal(dato.level, 'error');
  assert.equal(dato.message, 'falló algo');
  assert.equal(dato.evento, 'prueba');
  assert.ok(linea.endsWith('\n'));
});

test('oculta la contraseña de la cadena de conexión', () => {
  const texto = limpiar('no conecta a postgresql://neondb_owner:secreta123@host/db?sslmode=require');
  assert.ok(!texto.includes('secreta123'));
  assert.ok(texto.includes('postgresql://neondb_owner:***@host/db'));
});

test('oculta parámetros secretos', () => {
  assert.equal(limpiar('x?token=abc&y=1'), 'x?token=***&y=1');
});
