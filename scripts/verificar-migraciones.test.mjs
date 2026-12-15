// Ejecutar con: node --test scripts/verificar-migraciones.test.mjs
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { revisarMigraciones, textoDeAlerta } from './verificar-migraciones.mjs';

function carpetaCon(migraciones) {
  const raiz = mkdtempSync(join(tmpdir(), 'verif-migr-'));
  for (const [nombre, contenido] of Object.entries(migraciones)) {
    mkdirSync(join(raiz, nombre));
    if (contenido !== null) writeFileSync(join(raiz, nombre, 'migration.sql'), contenido);
  }
  return raiz;
}

test('migraciones limpias no dan problemas', () => {
  const raiz = carpetaCon({ '20261215180000_sede_logo': '-- Añade logo\nALTER TABLE "sedes" ADD COLUMN IF NOT EXISTS "logo" TEXT;\n' });
  assert.deepEqual(revisarMigraciones(raiz), []);
});

test('el BOM al inicio se detecta (la causa del 502 y del P3009)', () => {
  const raiz = carpetaCon({ '20261215180000_sede_logo': '﻿ALTER TABLE "sedes" ADD COLUMN "logo" TEXT;\n' });
  const problemas = revisarMigraciones(raiz);
  assert.equal(problemas.length, 1);
  assert.match(problemas[0].problema, /BOM/);
  assert.match(textoDeAlerta(problemas), /502/);
  assert.match(textoDeAlerta(problemas), /P3009/);
});

test('espacios de ancho cero, espacios raros y comillas curvas se detectan', () => {
  const raiz = carpetaCon({
    '20261215180000_a': 'ALTER TABLE​ "x" ADD COLUMN "y" TEXT;\n',
    '20261215190000_b': 'ALTER TABLE "x" ADD COLUMN "z" TEXT;\n',
    '20261215200000_c': "UPDATE \"x\" SET \"y\" = ‘hola’;\n",
  });
  const problemas = revisarMigraciones(raiz);
  assert.equal(problemas.length, 3);
});

test('las comillas curvas dentro de un comentario no molestan', () => {
  const raiz = carpetaCon({ '20261215180000_a': '-- “nota”\nSELECT 1;\n' });
  assert.deepEqual(revisarMigraciones(raiz), []);
});

test('falta el archivo, archivo vacío o nombre inválido', () => {
  const raiz = carpetaCon({ '20261215180000_sin_archivo': null, '20261215190000_vacia': '  \n', 'nombre malo': 'SELECT 1;' });
  const problemas = revisarMigraciones(raiz);
  assert.equal(problemas.length, 3);
});

test('las migraciones reales del proyecto están limpias', () => {
  assert.deepEqual(revisarMigraciones(), []);
});
