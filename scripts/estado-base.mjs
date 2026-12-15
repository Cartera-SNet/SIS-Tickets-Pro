// Consulta rápida (sin Prisma) para saber si la base ya está al día. Sirve para arrancar sin
// repetir `prisma migrate deploy` cuando el host despierta el servicio (Railway Serverless).
import { readdirSync } from 'node:fs';

/** Nombres de las migraciones que trae la imagen, una carpeta por migración. */
export function migracionesDeLaImagen(carpeta) {
  return readdirSync(carpeta, { withFileTypes: true })
    .filter((entrada) => entrada.isDirectory())
    .map((entrada) => entrada.name)
    .sort();
}

/**
 * Devuelve { alDia, hayUsuarios } o null si no se pudo consultar.
 * null significa "no lo sé": quien llama debe migrar como siempre.
 */
export async function estadoDeLaBase(url, carpetaMigraciones, cargarPg = () => import('pg')) {
  let cliente = null;
  try {
    const modulo = await cargarPg();
    const pg = modulo.default ?? modulo;
    cliente = new pg.Client({ connectionString: url, connectionTimeoutMillis: 15_000 });
    await cliente.connect();
    const aplicadas = await cliente.query(
      'SELECT migration_name FROM _prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL',
    );
    const hechas = new Set(aplicadas.rows.map((fila) => fila.migration_name));
    const alDia = migracionesDeLaImagen(carpetaMigraciones).every((nombre) => hechas.has(nombre));
    if (!alDia) {
      return { alDia: false, hayUsuarios: null };
    }
    const usuarios = await cliente.query('SELECT EXISTS (SELECT 1 FROM usuarios) AS hay');
    return { alDia: true, hayUsuarios: usuarios.rows[0].hay === true };
  } catch {
    return null;
  } finally {
    if (cliente) {
      await cliente.end().catch(() => undefined);
    }
  }
}

/**
 * Migraciones que Prisma dejó marcadas como fallidas (empezaron y no terminaron, ni se revirtieron).
 * Mientras exista una, Prisma se niega a aplicar cualquier otra (error P3009) y la app no arranca (502).
 * Devuelve la lista de nombres, o [] si no hay o no se pudo consultar.
 */
export async function migracionesFallidas(url, cargarPg = () => import('pg')) {
  let cliente = null;
  try {
    const modulo = await cargarPg();
    const pg = modulo.default ?? modulo;
    cliente = new pg.Client({ connectionString: url, connectionTimeoutMillis: 15_000 });
    await cliente.connect();
    const resultado = await cliente.query(
      'SELECT migration_name FROM _prisma_migrations WHERE finished_at IS NULL AND rolled_back_at IS NULL ORDER BY started_at',
    );
    return resultado.rows.map((fila) => fila.migration_name);
  } catch {
    return [];
  } finally {
    if (cliente) {
      await cliente.end().catch(() => undefined);
    }
  }
}
