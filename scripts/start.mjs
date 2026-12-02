// Arranque para producción (Railway u otro host con contenedor).
// 1) valida variables, 2) aplica migraciones, 3) carga los datos base solo si la base está vacía,
// 4) levanta la API, que también entrega la web compilada.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { setTimeout as esperar } from 'node:timers/promises';
import { estadoDeLaBase } from './estado-base.mjs';
import { urlsDeBase } from './preparar-base.mjs';

const faltan = ['DATABASE_URL', 'SECRET_KEY'].filter((nombre) => !process.env[nombre]?.trim());
if (faltan.length > 0) {
  console.error(`Faltan variables obligatorias: ${faltan.join(', ')}. Defínelas en el servicio y vuelve a desplegar.`);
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
  console.log('Migraciones al día: se omite prisma migrate deploy.');
}
for (let intento = 1; intento <= INTENTOS && !migrado; intento += 1) {
  console.log(`Aplicando migraciones (intento ${intento} de ${INTENTOS})...`);
  migrado = ejecutar('npm', ['run', 'migrate']);
  if (!migrado && intento < INTENTOS) {
    await esperar(5000);
  }
}
if (!migrado) {
  console.error('No se pudieron aplicar las migraciones. Revisa DATABASE_URL y que PostgreSQL esté activo.');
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
    console.log('Base vacía: cargando datos base y usuarios de demostración (@example.com).');
    if (!ejecutar('npm', ['run', 'seed', '-w', '@sis/api'])) {
      console.error('Falló la carga de datos base.');
      process.exit(1);
    }
  }
}

await import('../apps/api/dist/main.js');
