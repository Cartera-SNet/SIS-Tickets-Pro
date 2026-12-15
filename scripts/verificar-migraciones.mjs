// Revisa los archivos de apps/api/prisma/migrations ANTES de desplegar.
// Por qué existe: una migración con un carácter invisible al inicio (por ejemplo el BOM que añaden
// algunos editores, o una IA/herramienta externa) hace que Postgres la rechace. Prisma deja anotado
// «esta migración falló» (error P3009) y se niega a aplicar cualquier otra, la app no arranca y la
// web muestra el error 502. Ver docs/ERRORES-QUE-TUMBAN-EL-SITIO.md.
//
// Uso:  node scripts/verificar-migraciones.mjs     (termina con código 1 si hay un problema)
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const CARPETA_POR_DEFECTO = fileURLToPath(new URL('../apps/api/prisma/migrations/', import.meta.url));
const NOMBRE_VALIDO = /^\d{14}_[a-z0-9_]+$/;

const INVISIBLES = new Map([
  ['﻿', 'marca BOM (carácter invisible al inicio del archivo)'],
  ['​', 'espacio de ancho cero'],
  ['‌', 'carácter de ancho cero'],
  ['‍', 'carácter de ancho cero'],
  ['⁠', 'unidor de palabras invisible'],
  [' ', 'espacio de no separación (parece un espacio, pero Postgres no lo acepta)'],
  [' ', 'separador de línea raro'],
  [' ', 'separador de párrafo raro'],
  ['�', 'carácter de reemplazo (el archivo no está guardado en UTF-8)'],
]);
const COMILLAS_TIPOGRAFICAS = ['‘', '’', '“', '”'];

/** Devuelve la lista de problemas (vacía si todo está bien). Cada problema dice qué hacer. */
export function revisarMigraciones(carpeta = CARPETA_POR_DEFECTO) {
  const problemas = [];
  if (!existsSync(carpeta)) {
    return [{ migracion: '(carpeta)', problema: `No existe la carpeta ${carpeta}.` }];
  }
  const carpetas = readdirSync(carpeta, { withFileTypes: true }).filter((e) => e.isDirectory());
  for (const entrada of carpetas) {
    const nombre = entrada.name;
    const agregar = (problema) => problemas.push({ migracion: nombre, problema });
    if (!NOMBRE_VALIDO.test(nombre)) {
      agregar('El nombre de la carpeta debe ser AAAAMMDDHHMMSS_texto_en_minusculas (solo letras, números y guion bajo).');
    }
    const archivo = join(carpeta, nombre, 'migration.sql');
    if (!existsSync(archivo)) {
      agregar('Falta el archivo migration.sql dentro de la carpeta.');
      continue;
    }
    const bytes = readFileSync(archivo);
    if (bytes.length === 0 || bytes.toString('utf8').trim() === '') {
      agregar('El archivo migration.sql está vacío.');
      continue;
    }
    if (bytes.includes(0)) {
      agregar('El archivo tiene bytes nulos (parece guardado en UTF-16). Guárdalo como UTF-8 sin BOM.');
      continue;
    }
    const texto = bytes.toString('utf8');
    for (const [caracter, descripcion] of INVISIBLES) {
      const posicion = texto.indexOf(caracter);
      if (posicion >= 0) {
        const linea = texto.slice(0, posicion).split('\n').length;
        agregar(`Tiene ${descripcion} en la línea ${linea}. Bórralo y guarda el archivo como UTF-8 sin BOM.`);
      }
    }
    const lineas = texto.split('\n');
    lineas.forEach((contenido, indice) => {
      if (contenido.trimStart().startsWith('--')) return;
      for (const comilla of COMILLAS_TIPOGRAFICAS) {
        if (contenido.includes(comilla)) {
          agregar(`Tiene comillas «curvas» en la línea ${indice + 1}. En SQL se usan comillas rectas (' o ").`);
          break;
        }
      }
    });
  }
  return problemas;
}

export function textoDeAlerta(problemas) {
  const lista = problemas.map((p) => `  - ${p.migracion}: ${p.problema}`).join('\n');
  return [
    'ALERTA: una migración de la base de datos tiene un problema.',
    lista,
    'Si esto se despliega, Postgres la rechaza, Prisma deja la migración marcada como fallida (error P3009),',
    'ya no aplica ninguna migración más, la app no arranca y la web muestra el ERROR 502.',
    'Corrige el archivo (UTF-8 sin BOM, sin caracteres invisibles) o crea una migración nueva. Guía: docs/ERRORES-QUE-TUMBAN-EL-SITIO.md',
  ].join('\n');
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const problemas = revisarMigraciones();
  if (problemas.length > 0) {
    process.stderr.write(`${textoDeAlerta(problemas)}\n`);
    process.exit(1);
  }
  process.stdout.write('Migraciones revisadas: sin caracteres invisibles ni nombres raros.\n');
}
