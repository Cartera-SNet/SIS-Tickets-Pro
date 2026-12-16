// Revisa que los manuales acompañen cada cambio de código.
//  - Local: mira lo que está sin guardar en git (git status).
//  - CI: mira el último commit (HEAD~1..HEAD).
// Si no hay git, solo comprueba que el manual de desarrollador exista.
import { execSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';

const MANUAL_DEV = 'MANUAL_DE_DESARROLLADOR.md';
const CODIGO = /^(apps|packages)\/.*\.(ts|tsx|css|prisma|sql|mjs|js)$|^scripts\/.*\.mjs$/;
const PRUEBAS = /\.(spec|test)\.(ts|tsx|mjs)$/;

export function problemas(archivosCambiados, textoManual) {
  const lista = [];
  if (!textoManual || !textoManual.includes('Registro de cambios')) {
    lista.push(`${MANUAL_DEV} no existe o perdió su «Registro de cambios».`);
  }
  const hayCodigo = archivosCambiados.some((archivo) => CODIGO.test(archivo) && !PRUEBAS.test(archivo));
  if (hayCodigo && !archivosCambiados.includes(MANUAL_DEV)) {
    lista.push(`Cambiaste código pero no actualizaste ${MANUAL_DEV}. Agrega una línea al «Registro de cambios».`);
  }
  const cambioPantalla = archivosCambiados.some((archivo) => /^apps\/web\/src\/pages\/.*\.tsx$/.test(archivo));
  if (cambioPantalla && !archivosCambiados.includes('apps/web/src/pages/manual-datos.ts')) {
    lista.push(
      'Cambiaste una pantalla: revisa si el manual de usuario (manual-datos.ts) debe cambiar y corre «npm run manual».',
    );
  }
  return lista;
}

function archivosDelCambio() {
  try {
    const comando = process.env.CI ? 'git diff --name-only HEAD~1 HEAD' : 'git status --porcelain';
    const salida = execSync(comando, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    return salida
      .split('\n')
      .map((linea) => (process.env.CI ? linea : linea.slice(3)).trim())
      .filter(Boolean);
  } catch {
    return null;
  }
}

if (process.argv[1] && process.argv[1].endsWith('verificar-manuales.mjs')) {
  const texto = existsSync(MANUAL_DEV) ? readFileSync(MANUAL_DEV, 'utf8') : '';
  const cambios = archivosDelCambio() ?? [];
  const lista = problemas(cambios, texto);
  if (lista.length > 0) {
    console.error('Manuales sin actualizar:');
    for (const linea of lista) console.error(` - ${linea}`);
    process.exit(1);
  }
  console.log('Manuales al día.');
}
