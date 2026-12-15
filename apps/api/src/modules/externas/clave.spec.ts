import {
  claveTemporal,
  correoValido,
  errorDeClave,
  hashClave,
  nombreEmpresaExterna,
  usuarioLocalValido,
  verificarClave,
} from './clave';

describe('claves de cuentas externas', () => {
  it('guarda solo la huella y la reconoce', async () => {
    const huella = await hashClave('Clave2026x');
    expect(huella).not.toContain('Clave2026x');
    expect(await verificarClave('Clave2026x', huella)).toBe(true);
    expect(await verificarClave('clave2026x', huella)).toBe(false);
    expect(await verificarClave('lo que sea', null)).toBe(false);
    expect(await verificarClave('lo que sea', 'texto-raro')).toBe(false);
  });

  it('dos huellas de la misma clave son distintas', async () => {
    expect(await hashClave('Clave2026x')).not.toBe(await hashClave('Clave2026x'));
  });

  it('pide 8 caracteres con letras y números', () => {
    expect(errorDeClave('corta1')).toMatch(/8/);
    expect(errorDeClave('sololetrasaqui')).toMatch(/letras y números/);
    expect(errorDeClave('1234567890')).toMatch(/letras y números/);
    expect(errorDeClave('Buena2026')).toBeNull();
  });

  it('la clave temporal cumple las reglas y no usa letras confusas', () => {
    for (let i = 0; i < 50; i += 1) {
      const clave = claveTemporal();
      expect(clave).toHaveLength(10);
      expect(errorDeClave(clave)).toBeNull();
      expect(clave).not.toMatch(/[0OIl1]/);
    }
  });

  it('los nombres de empresas externas van en mayúsculas', () => {
    expect(nombreEmpresaExterna('  Salud Net   de Colombia sas ')).toBe('SALUD NET DE COLOMBIA SAS');
    expect(nombreEmpresaExterna('Clínica Ñandú')).toBe('CLÍNICA ÑANDÚ');
  });

  it('valida correo y usuario', () => {
    expect(correoValido('ana@empresa.com')).toBe(true);
    expect(correoValido('ana@empresa')).toBe(false);
    expect(usuarioLocalValido('ana.perez')).toBe(true);
    expect(usuarioLocalValido('a b')).toBe(false);
    expect(usuarioLocalValido('ab')).toBe(false);
  });
});
