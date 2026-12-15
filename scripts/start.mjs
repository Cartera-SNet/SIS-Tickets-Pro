// Arranque para producción (Railway u otro host con contenedor).
// 1) valida variables, 2) aplica migraciones, 3) carga los datos base solo si la base está vacía,
// 4) levanta la API, que también entrega la web compilada.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { setTimeout as esperar } from 'node:timers/promises';
import { estadoDeLaBase, migracionesFallidas } from './estado-base.mjs';
import { urlsDeBase } from './preparar-base.mjs';
import { registrar } from './registro.mjs';
import { revisarMigraciones } from './verificar-migraciones.mjs';

const faltan = ['DATABASE_URL', 'SECRET_KEY'].filter((nombre) => !process.env[nombre]?.trim());
if (faltan.length > 0) {
  registrar(
    'error',
    `Faltan variables obligatorias: ${faltan.join(', ')}. Defínelas en Railway → Variables y vuelve a desplegar.`,
    { evento: 'arranque_variables_faltantes', faltan },
  );
  process.exit(1);
}

// Alerta temprana: un archivo de migración dañado (BOM, caracteres invisibles) haría que Prisma
// marque la migración como fallida (P3009) y la web quede en 502. Se avisa antes de tocar la base.
const problemasDeMigraciones = revisarMigraciones();
if (problemasDeMigraciones.length > 0) {
  registrar(
    'error',
    'Una migración de la base tiene un problema y, si se aplica, la web quedará en error 502 (Prisma P3009). Corrige el archivo y vuelve a desplegar: ver docs/ERRORES-QUE-TUMBAN-EL-SITIO.md.',
    { evento: 'arranque_migracion_danada', problemas: problemasDeMigraciones },
  );
  process.exit(1);
}

const urls = urlsDeBase(process.env.DATABASE_URL);
process.env.DIRECT_URL = urls.directa;
process.env.DATABASE_URL = urls.directa;

function ejecutar(comando, argumentos) {
  return spawnSync(comando, argumentos, { stdio: 'inherit', env: process.env }).status === 0;
}

// Si el host duerme el servicio, cada despertar vuelve a pasar por aquí. Con la base al día
// se omite `prisma migrate deploy` (lo más lento del arranque). Si la consulta falla, se migra como siempre.
const estado = await estadoDeLaBase(
  process.env.DATABASE_URL,
  fileURLToPath(new URL('../apps/api/prisma/migrations/', import.meta.url)),
);

// La base puede tardar unos segundos en aceptar conexiones justo después de crearse.
const INTENTOS = 6;
let migrado = estado?.alDia === true;
if (migrado) {
  registrar('info', 'Migraciones al día: se omite prisma migrate deploy.', { evento: 'arranque_migraciones' });
} else if (estado === null) {
  registrar('warn', 'No se pudo consultar el estado de la base; se aplicarán las migraciones por seguridad.', {
    evento: 'arranque_estado_base',
  });
}
for (let intento = 1; intento <= INTENTOS && !migrado; intento += 1) {
  registrar('info', `Aplicando migraciones (intento ${intento} de ${INTENTOS})...`, { evento: 'arranque_migraciones' });
  migrado = ejecutar('npm', ['run', 'migrate']);
  if (!migrado && intento < INTENTOS) {
    await esperar(5000);
  }
}
if (!migrado) {
  const fallidas = await migracionesFallidas(process.env.DATABASE_URL);
  if (fallidas.length > 0) {
    registrar(
      'error',
      `La migración ${fallidas.join(', ')} quedó marcada como fallida en la base (Prisma P3009). Por eso la web da error 502: Prisma no aplica más migraciones hasta resolverla. Solución: corrige el archivo de esa migración y marca la fila como revertida (UPDATE _prisma_migrations SET rolled_back_at = now() WHERE migration_name = '<nombre>' AND finished_at IS NULL). Guía: docs/ERRORES-QUE-TUMBAN-EL-SITIO.md.`,
      { evento: 'arranque_migracion_fallida_p3009', migraciones: fallidas },
    );
  }
  registrar(
    'error',
    `No se pudieron aplicar las migraciones tras ${INTENTOS} intentos. Revisa DATABASE_URL (en Neon, el host directo, sin -pooler) y que la base esté activa. El motivo está en las líneas de Prisma justo arriba.`,
    { evento: 'arranque_migraciones_fallidas' },
  );
  process.exit(1);
}

const yaHayUsuarios = estado?.alDia === true && estado.hayUsuarios === true;
if (process.env.SKIP_SEED !== 'true' && !yaHayUsuarios) {
  const { PrismaClient } = await import('@prisma/client');
  const prisma = new PrismaClient();
  let usuarios = 0;
  try {
    usuarios = await prisma.usuario.count();
  } finally {
    await prisma.$disconnect();
  }
  if (usuarios === 0) {
    registrar('info', 'Base vacía: cargando datos base y usuarios de demostración (@example.com).', {
      evento: 'arranque_seed',
    });
    if (!ejecutar('npm', ['run', 'seed', '-w', '@sis/api'])) {
      registrar('error', 'Falló la carga de datos base. El motivo está en las líneas del seed justo arriba.', {
        evento: 'arranque_seed_fallido',
      });
      process.exit(1);
    }
  }
}

try {
  await import('../apps/api/dist/main.js');
} catch (error) {
  registrar('error', `No se pudo cargar la API: ${error instanceof Error ? error.message : String(error)}`, {
    evento: 'arranque_api_fallida',
    pila: error instanceof Error ? error.stack?.split('\n').slice(0, 8).join('\n') : undefined,
  });
  process.exit(1);
}
