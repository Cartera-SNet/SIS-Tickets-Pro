import { describe, expect, it } from 'vitest';
import { esNombrePersonaValido, normalizarNombre } from './nombre';

describe('nombres de personas', () => {
  it('deja cada nombre y apellido con inicial mayúscula y el resto en minúscula', () => {
    expect(normalizarNombre('juan perez')).toBe('Juan Perez');
    expect(normalizarNombre('ANIBAL CASTRO')).toBe('Anibal Castro');
    expect(normalizarNombre('JuAn AngunLO')).toBe('Juan Angunlo');
    expect(normalizarNombre('ana-maría')).toBe('Ana-María');
  });

  it('valida una casilla de nombre', () => {
    expect(esNombrePersonaValido('Ana')).toBe(true);
    expect(esNombrePersonaValido('')).toBe(false);
    expect(esNombrePersonaValido('J4')).toBe(false);
    expect(esNombrePersonaValido('Li')).toBe(true);
    expect(esNombrePersonaValido('A')).toBe(true);
  });
});
