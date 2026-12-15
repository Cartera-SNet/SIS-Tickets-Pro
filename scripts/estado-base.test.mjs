// Prueba sin base de datos real: se inyecta un cliente `pg` falso.
// Ejecutar con: node --test scripts/estado-base.test.mjs
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { estadoDeLaBase, migracionesDeLaImagen, migracionesFallidas } from './estado-base.mjs';

function carpetaCon(...nombres) {
  const carpeta = mkdtempSync(join(tmpdir(), 'migraciones-'));
  for (const nombre of nombres) {
    mkdirSync(join(carpeta, nombre));
  }
  return carpeta;
}

function pgFalso({ aplicadas = [], hayUsuarios = false, falla = null }) {
  const cerrado = { valor: false };
  class Client {
    async connect() {
      if (falla === 'conexion') throw new Error('ECONNREFUSED');
    }
    async query(sql) {
      if (sql.includes('_prisma_migrations')) {
        if (falla === 'sin_tabla') throw new Error('relation "_prisma_migrations" does not exist');
        return { rows: aplicadas.map((migration_name) => ({ migration_name })) };
      }
      return { rows: [{ hay: hayUsuarios }] };
    }
    async end() {
      cerrado.valor = true;
    }
  }
  return { cargar: async () => ({ default: { Client } }), cerrado };
}

test('lista las migraciones de la imagen en orden', () => {
  assert.deepEqual(migracionesDeLaImagen(carpetaCon('2_b', '1_a')), ['1_a', '2_b']);
});

test('base al día con usuarios: no hay que migrar ni sembrar', async () => {
  const pg = pgFalso({ aplicadas: ['1_a', '2_b'], hayUsuarios: true });
  const estado = await estadoDeLaBase('postgresql://x', carpetaCon('1_a', '2_b'), pg.cargar);
  assert.deepEqual(estado, { alDia: true, hayUsuarios: true });
  assert.equal(pg.cerrado.valor, true);
});

test('base al día pero vacía: hay que sembrar', async () => {
  const pg = pgFalso({ aplicadas: ['1_a'], hayUsuarios: false });
  const estado = await estadoDeLaBase('postgresql://x', carpetaCon('1_a'), pg.cargar);
  assert.deepEqual(estado, { alDia: true, hayUsuarios: false });
});

test('falta una migración: no está al día', async () => {
  const pg = pgFalso({ aplicadas: ['1_a'] });
  const estado = await estadoDeLaBase('postgresql://x', carpetaCon('1_a', '2_b'), pg.cargar);
  assert.deepEqual(estado, { alDia: false, hayUsuarios: null });
});

test('base nueva sin tabla de migraciones: no se sabe, se migra', async () => {
  const pg = pgFalso({ falla: 'sin_tabla' });
  assert.equal(await estadoDeLaBase('postgresql://x', carpetaCon('1_a'), pg.cargar), null);
  assert.equal(pg.cerrado.valor, true);
});

test('si no conecta: no se sabe, se migra', async () => {
  const pg = pgFalso({ falla: 'conexion' });
  assert.equal(await estadoDeLaBase('postgresql://x', carpetaCon('1_a'), pg.cargar), null);
});

test('si el módulo pg no existe: no se sabe, se migra', async () => {
  const sinPg = async () => {
    throw new Error('Cannot find package pg');
  };
  assert.equal(await estadoDeLaBase('postgresql://x', carpetaCon('1_a'), sinPg), null);
});

test('detecta migraciones marcadas como fallidas (P3009 → error 502)', async () => {
  const pg = pgFalso({ aplicadas: ['20261215180000_sede_logo_archivo'] });
  const fallidas = await migracionesFallidas('postgresql://x', pg.cargar);
  assert.deepEqual(fallidas, ['20261215180000_sede_logo_archivo']);
  assert.equal(pg.cerrado.valor, true);
});

test('si no se puede consultar, migracionesFallidas devuelve lista vacía', async () => {
  const pg = pgFalso({ falla: 'conexion' });
  assert.deepEqual(await migracionesFallidas('postgresql://x', pg.cargar), []);
});
