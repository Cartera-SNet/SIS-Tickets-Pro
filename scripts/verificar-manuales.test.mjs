import assert from 'node:assert/strict';
import test from 'node:test';
import { problemas } from './verificar-manuales.mjs';

const MANUAL = '## 12. Registro de cambios';

test('sin código cambiado no pide nada', () => {
  assert.deepEqual(problemas(['docs/otro.md'], MANUAL), []);
});

test('código cambiado sin el manual de desarrollador falla', () => {
  const lista = problemas(['apps/api/src/modules/tickets/tickets.service.ts'], MANUAL);
  assert.equal(lista.length, 1);
});

test('código y manual de desarrollador juntos pasan', () => {
  assert.deepEqual(problemas(['apps/api/src/app.module.ts', 'MANUAL_DE_DESARROLLADOR.md'], MANUAL), []);
});

test('solo pruebas cambiadas no piden manual', () => {
  assert.deepEqual(problemas(['apps/api/src/app.spec.ts'], MANUAL), []);
});

test('una pantalla sin tocar el manual de usuario avisa', () => {
  const lista = problemas(['apps/web/src/pages/TicketsPage.tsx', 'MANUAL_DE_DESARROLLADOR.md'], MANUAL);
  assert.equal(lista.length, 1);
});

test('si el manual no existe falla', () => {
  assert.equal(problemas([], '').length, 1);
});
