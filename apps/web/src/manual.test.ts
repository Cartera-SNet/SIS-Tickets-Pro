import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { menuVisible } from './navigation';
import { MANUALES } from './pages/manual-datos';
import { manualEnMarkdown } from './pages/manual-markdown';
import { PERMISOS_POR_ROL } from '@sis/shared';

describe('manual de usuario', () => {
  it('MANUAL_DE_USUARIO.md está al día con el texto de la app (si falla: npm run manual)', () => {
    const archivo = readFileSync(new URL('../../../MANUAL_DE_USUARIO.md', import.meta.url), 'utf8');
    expect(archivo).toBe(manualEnMarkdown());
  });

  it('cada rol tiene su propio manual y el solicitante no ve cosas de administración', () => {
    const titulos = (rol: keyof typeof MANUALES) => MANUALES[rol].map((seccion) => seccion.titulo);
    expect(titulos('SOLICITANTE')).toContain('Crear un ticket');
    expect(titulos('SOLICITANTE')).not.toContain('Configuración');
    expect(titulos('SOLICITANTE')).not.toContain('Base de conocimiento');
    expect(titulos('TECNICO')).toContain('Escalar un caso');
    expect(titulos('TECNICO')).not.toContain('Base de conocimiento');
    expect(titulos('ADMINISTRADOR')).toContain('Base de conocimiento');
    expect(titulos('ADMINISTRADOR')).toContain('Asignar tickets y niveles');
  });

  it('solo el administrador tiene Base de conocimiento en el menú', () => {
    const etiquetas = (rol: keyof typeof PERMISOS_POR_ROL) =>
      menuVisible([...PERMISOS_POR_ROL[rol]]).map((item) => item.etiqueta);
    expect(etiquetas('ADMINISTRADOR')).toContain('Base de conocimiento');
    expect(etiquetas('TECNICO')).not.toContain('Base de conocimiento');
    expect(etiquetas('SOLICITANTE')).not.toContain('Base de conocimiento');
  });
});
