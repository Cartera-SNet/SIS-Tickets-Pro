import { describirError, registrar } from './registro';

describe('registro', () => {
  let escrito: string[];
  let espia: jest.SpyInstance;

  beforeEach(() => {
    escrito = [];
    espia = jest.spyOn(process.stdout, 'write').mockImplementation((texto: string | Uint8Array) => {
      escrito.push(String(texto));
      return true;
    });
  });

  afterEach(() => espia.mockRestore());

  it('escribe una línea de JSON con level y message', () => {
    registrar('error', 'algo falló', { evento: 'prueba', status: 500 });
    expect(escrito).toHaveLength(1);
    expect(escrito[0].endsWith('\n')).toBe(true);
    expect(JSON.parse(escrito[0])).toMatchObject({ level: 'error', message: 'algo falló', evento: 'prueba', status: 500 });
  });

  it('no deja contraseñas de la base ni parámetros secretos en el log', () => {
    registrar('error', 'fallo con postgresql://neondb_owner:clave-secreta@host/db?x=1 y PasswordUsu=abc123&otro=1');
    const texto = escrito.join('');
    expect(texto).not.toContain('clave-secreta');
    expect(texto).not.toContain('abc123');
    expect(texto).toContain('postgresql://neondb_owner:***@host/db');
  });

  it('describe un error con su tipo y solo las primeras líneas de la pila', () => {
    const error = new TypeError('no es una función');
    const descrito = describirError(error);
    expect(descrito.tipo).toBe('TypeError');
    expect(descrito.mensaje).toBe('no es una función');
    expect((descrito.pila ?? '').split('\n').length).toBeLessThanOrEqual(8);
  });

  it('acepta valores que no son Error', () => {
    expect(describirError('texto suelto')).toEqual({ tipo: 'string', mensaje: 'texto suelto' });
  });
});
