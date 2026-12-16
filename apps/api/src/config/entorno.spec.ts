import { avisosProduccion, leerEntorno } from './entorno';

describe('leerEntorno', () => {
  it('usa mock y dev cuando no hay variables', () => {
    const entorno = leerEntorno({});
    expect(entorno.whatsappMode).toBe('mock');
    expect(entorno.authMode).toBe('dev');
    expect(entorno.databaseUrl).toBeNull();
  });

  it('rechaza un modo desconocido', () => {
    expect(() => leerEntorno({ ESCULAPIO_MODE: 'apagado' })).toThrow(/ESCULAPIO_MODE/);
  });

  it('exige SECRET_KEY en producción', () => {
    expect(() => leerEntorno({ NODE_ENV: 'production', DATABASE_URL: 'postgresql://local/db' })).toThrow(
      /SECRET_KEY/,
    );
  });

  it('avisa de los modos de demostración solo en producción', () => {
    const base = { DATABASE_URL: 'postgresql://local/db', SECRET_KEY: 'clave' };
    expect(avisosProduccion(leerEntorno({ ...base, NODE_ENV: 'production' }))).toHaveLength(2);
    expect(avisosProduccion(leerEntorno({}))).toEqual([]);
    const real = leerEntorno({
      ...base,
      NODE_ENV: 'production',
      AUTH_MODE: 'oidc',
      ESCULAPIO_MODE: 'real',
      GOOGLE_AUTH_ACTIVO: 'si',
      GOOGLE_AUTH_MODE: 'real',
      GOOGLE_CLIENT_ID: 'cliente',
      GOOGLE_CLIENT_SECRET: 'secreto',
      GOOGLE_REDIRECT_URI: 'https://mesa.test/auth/google/callback',
      ESCULAPIO_API_KEY: 'clave',
      ESCULAPIO_INSECURE_TLS: 'false',
      ESCULAPIO_CATALOGO_USUARIO: 'u',
      ESCULAPIO_CATALOGO_CLAVE: 'c',
    });
    expect(avisosProduccion(real)).toEqual([]);
    const sinClave = leerEntorno({
      ...base,
      NODE_ENV: 'production',
      AUTH_MODE: 'oidc',
      ESCULAPIO_MODE: 'real',
      GOOGLE_AUTH_ACTIVO: 'si',
      GOOGLE_AUTH_MODE: 'real',
    });
    expect(avisosProduccion(sinClave)).toEqual([
      expect.stringContaining('ESCULAPIO_API_KEY'),
      expect.stringContaining('ESCULAPIO_CATALOGO_USUARIO'),
      expect.stringContaining('ESCULAPIO_INSECURE_TLS'),
      expect.stringContaining('GOOGLE_CLIENT_ID'),
    ]);
  });

  it('deja el ingreso con Google apagado salvo que se active', () => {
    expect(leerEntorno({}).googleActivo).toBe(false);
    expect(leerEntorno({ GOOGLE_AUTH_ACTIVO: 'si' }).googleActivo).toBe(true);
    expect(leerEntorno({ GOOGLE_AUTH_ACTIVO: 'no' }).googleActivo).toBe(false);
  });

  it('con Claude no pide LLM_BASE_URL, pero sí la clave y el modelo', () => {
    const base = { NODE_ENV: 'production', DATABASE_URL: 'postgresql://local/db', SECRET_KEY: 'clave', AUTH_MODE: 'oidc', ESCULAPIO_MODE: 'real', ESCULAPIO_API_KEY: 'x', ESCULAPIO_CATALOGO_USUARIO: 'u', ESCULAPIO_CATALOGO_CLAVE: 'c', ESCULAPIO_INSECURE_TLS: 'false' };
    const completo = leerEntorno({ ...base, LLM_MODE: 'real', LLM_PROVIDER: 'anthropic', LLM_API_KEY: 'k', LLM_MODEL: 'm' });
    expect(completo.llmProveedor).toBe('anthropic');
    expect(avisosProduccion(completo)).toEqual([]);
    const sinClave = leerEntorno({ ...base, LLM_MODE: 'real', LLM_PROVIDER: 'anthropic' });
    expect(avisosProduccion(sinClave)).toEqual([expect.stringContaining('LLM_PROVIDER=anthropic')]);
    expect(leerEntorno({}).llmProveedor).toBe('openai');
  });

  it('avisa si no se verifica el certificado de Esculapio', () => {
    const base = { NODE_ENV: 'production', DATABASE_URL: 'postgresql://local/db', SECRET_KEY: 'clave', AUTH_MODE: 'oidc', ESCULAPIO_MODE: 'real', ESCULAPIO_API_KEY: 'x', ESCULAPIO_CATALOGO_USUARIO: 'u', ESCULAPIO_CATALOGO_CLAVE: 'c' };
    expect(avisosProduccion(leerEntorno(base))).toEqual([expect.stringContaining('ESCULAPIO_INSECURE_TLS')]);
    expect(avisosProduccion(leerEntorno({ ...base, ESCULAPIO_INSECURE_TLS: 'false' }))).toEqual([]);
  });

  it('avisa si faltan el usuario y la clave del catálogo de Esculapio', () => {
    const base = { NODE_ENV: 'production', DATABASE_URL: 'postgresql://local/db', SECRET_KEY: 'clave', AUTH_MODE: 'oidc', ESCULAPIO_MODE: 'real', ESCULAPIO_API_KEY: 'x', ESCULAPIO_INSECURE_TLS: 'false' };
    expect(avisosProduccion(leerEntorno(base))).toEqual([expect.stringContaining('ESCULAPIO_CATALOGO_USUARIO')]);
    expect(avisosProduccion(leerEntorno({ ...base, ESCULAPIO_CATALOGO_USUARIO: 'u', ESCULAPIO_CATALOGO_CLAVE: 'c' }))).toEqual([]);
  });
});
