// Escribe MANUAL_DE_USUARIO.md a partir del texto que muestra la app (apps/web/src/pages/manual-datos.ts).
import { writeFileSync } from 'node:fs';
import { manualEnMarkdown } from '../apps/web/src/pages/manual-markdown';

writeFileSync(new URL('../MANUAL_DE_USUARIO.md', import.meta.url), manualEnMarkdown(), 'utf8');
console.log('MANUAL_DE_USUARIO.md actualizado.');
