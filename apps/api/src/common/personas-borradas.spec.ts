import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

function archivos(carpeta: string): string[] {
  return readdirSync(carpeta).flatMap((nombre) => {
    const ruta = join(carpeta, nombre);
    if (statSync(ruta).isDirectory()) return archivos(ruta);
    return ruta.endsWith('.ts') && !ruta.endsWith('.spec.ts') ? [ruta] : [];
  });
}

/**
 * Una persona dada de baja queda con `deletedAt`, pero su campo `activo` puede seguir en true.
 * Por eso toda lista de usuarios que filtre por `activo` también debe filtrar por `deletedAt`.
 */
describe('listas de personas', () => {
  it('toda consulta de usuarios que filtra por «activo» también excluye a los borrados', () => {
    const raiz = join(__dirname, '..');
    const faltan: string[] = [];
    for (const ruta of archivos(raiz)) {
      const texto = readFileSync(ruta, 'utf8');
      const patron = /prisma\.usuario\.(findMany|findFirst|count)\(/g;
      let coincidencia: RegExpExecArray | null;
      while ((coincidencia = patron.exec(texto))) {
        const consulta = texto.slice(coincidencia.index, coincidencia.index + 500);
        const donde = consulta.slice(0, consulta.search(/select:|include:|orderBy:|take:|\}\);/) + 1 || 500);
        if (/activo:\s*true/.test(donde) && !/deletedAt/.test(donde)) {
          faltan.push(`${ruta.replace(raiz, 'src')}: ${donde.replace(/\s+/g, ' ').slice(0, 120)}`);
        }
      }
    }
    expect(faltan).toEqual([]);
  });
});
