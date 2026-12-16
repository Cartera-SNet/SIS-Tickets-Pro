import { GUIA_DE_ATENCION, TEMAS, buscarTemas, textoDeConocimiento } from './conocimiento-ti';

describe('conocimiento de apoyo del asistente', () => {
  it('encuentra el tema de impresora para una queja común', () => {
    const temas = buscarTemas('La impresora no imprime y los documentos se quedan en la cola de impresión');
    expect(temas[0]?.id).toBe('impresora-cola');
  });

  it('entiende sin tildes y con mayúsculas', () => {
    expect(buscarTemas('NO TENGO INTERNET EN EL PUESTO')[0]?.id).toBe('wifi-sin-internet');
    expect(buscarTemas('outlook dice desconectado')[0]?.id).toBe('outlook-no-conecta');
  });

  it('no inventa un tema cuando no se parece a nada', () => {
    expect(buscarTemas('quiero saber el horario de la cafetería')).toEqual([]);
    expect(buscarTemas('')).toEqual([]);
  });

  it('devuelve como máximo dos temas', () => {
    expect(buscarTemas('internet lento outlook impresora wifi pantalla azul').length).toBeLessThanOrEqual(2);
  });

  it('a la persona no técnica solo le da pasos sencillos, sin comandos', () => {
    const texto = textoDeConocimiento(TEMAS, false);
    expect(texto).not.toMatch(/ipconfig|netsh|services\.msc|regedit|powershell/i);
  });

  it('al equipo de TI le da los pasos técnicos', () => {
    const texto = textoDeConocimiento(buscarTemas('wifi sin internet'), true);
    expect(texto).toContain('ipconfig');
  });

  it('no pide ni guarda claves', () => {
    const cuenta = buscarTemas('olvidé la contraseña y mi cuenta está bloqueada')[0];
    expect(cuenta?.id).toBe('cuenta-bloqueada');
    expect(cuenta?.sencillo).toMatch(/no escribas tu clave/i);
  });

  it('la guía de atención pide ir directo al punto y no inventar', () => {
    expect(GUIA_DE_ATENCION).toContain('Ve directo al punto');
    expect(GUIA_DE_ATENCION).toContain('No inventes');
    expect(GUIA_DE_ATENCION.length).toBeLessThan(2000);
  });

  it('todos los temas tienen palabras y pasos', () => {
    for (const tema of TEMAS) {
      expect(tema.palabras.length).toBeGreaterThan(0);
      expect(tema.sencillo.length).toBeGreaterThan(20);
    }
  });
});
