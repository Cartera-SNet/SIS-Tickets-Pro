import { INTRO, MANUALES, NOMBRE_ROL, type RolManual } from './manual-datos';

const ORDEN: RolManual[] = ['SOLICITANTE', 'TECNICO', 'ADMINISTRADOR'];

/** El manual completo en Markdown: la misma información que ve cada rol en el menú «Manual» de la app. */
export function manualEnMarkdown(): string {
  const partes: string[] = [
    '# Manual de usuario · SIS Mesa de Ayuda',
    '',
    '> Este archivo se genera desde `apps/web/src/pages/manual-datos.ts`, el mismo texto que muestra el menú **Manual** de la app.',
    '> No lo edite a mano: cambie ese archivo y ejecute `npm run manual`.',
    '',
    'Hay un manual para cada rol. En la app cada persona ve solo el suyo; el administrador puede leer los tres.',
    '',
    ...ORDEN.map((rol) => `- [Manual del ${NOMBRE_ROL[rol].toLowerCase()}](#manual-del-${NOMBRE_ROL[rol].toLowerCase()})`),
    '',
    'Guías para quien administra el sistema: [`docs/MANUAL-CONFIGURACION.md`](docs/MANUAL-CONFIGURACION.md) (variables y arquitectura) y [`docs/railway.md`](docs/railway.md) (despliegue y lectura del log).',
    '',
  ];
  for (const rol of ORDEN) {
    partes.push('---', '', `## Manual del ${NOMBRE_ROL[rol].toLowerCase()}`, '', INTRO[rol], '');
    for (const seccion of MANUALES[rol]) {
      partes.push(`### ${seccion.titulo}`, '');
      for (const paso of seccion.pasos) partes.push(`- ${paso}`);
      partes.push('');
      for (const figura of seccion.figuras ?? []) {
        partes.push(`![${figura.alt}](docs${figura.src}) \n*${figura.pie}*`, '');
      }
    }
  }
  return `${partes.join('\n').replace(/\n{3,}/g, '\n\n').trimEnd()}\n`;
}
