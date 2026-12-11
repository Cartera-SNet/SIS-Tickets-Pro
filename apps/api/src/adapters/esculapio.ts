import { request as httpRequest } from 'node:http';
import { request as httpsRequest } from 'node:https';
import type { Entorno } from '../config/entorno';
import { redactarSecretos } from './redactar-url';
import type { CredencialesEsculapio, EmpresaEsculapio, EsculapioClient, ServidorEsculapio } from './contratos';

const SERVIDOR_FICTICIO: ServidorEsculapio = {
  $id: '1',
  Descripcion: 'Servidor de prueba',
  Ip_Conexion: '10.0.0.10',
  Puerto: 3306,
  Usuario: 'consulta',
};

type RespuestaHttp = { status: number; texto: string };

export class EsculapioMock implements EsculapioClient {
  readonly modo = 'mock' as const;

  async obtenerServidores(): Promise<ServidorEsculapio[]> {
    return [SERVIDOR_FICTICIO];
  }

  async obtenerEmpresas(credenciales: CredencialesEsculapio): Promise<EmpresaEsculapio[]> {
    if (!credenciales.password || credenciales.password === 'invalida') {
      return [];
    }
    return [{ cod: '01', nombre: 'Clínica Ejemplo', sede: 'Sede Norte' }];
  }

  async validarUsuario(credenciales: CredencialesEsculapio): Promise<boolean> {
    return Boolean(credenciales.password) && credenciales.password !== 'invalida';
  }
}

export class EsculapioReal implements EsculapioClient {
  readonly modo = 'real' as const;
  private cache: { at: number; datos: ServidorEsculapio[] } | null = null;
  private readonly baseNormalizada: string;

  constructor(
    baseUrl: string,
    private readonly insecureTls = true,
    private readonly apiKey: string | null = null,
  ) {
    this.baseNormalizada = normalizarBaseApi(baseUrl);
  }

  async obtenerServidores(): Promise<ServidorEsculapio[]> {
    if (this.cache && Date.now() - this.cache.at < 5 * 60 * 1000) {
      return this.cache.datos;
    }
    try {
      const datos = await this.pedirJson('GET', 'Usuarios/obtener-servidores');
      const lista = extraerLista(datos) as ServidorEsculapio[];
      this.cache = { at: Date.now(), datos: lista };
      return lista;
    } catch (error) {
      if (this.cache) {
        return this.cache.datos;
      }
      throw error;
    }
  }

  async validarUsuario(credenciales: CredencialesEsculapio): Promise<boolean> {
    return Boolean(await this.obtenerToken(credenciales));
  }

  async obtenerEmpresas(credenciales: CredencialesEsculapio): Promise<EmpresaEsculapio[]> {
    const token = await this.obtenerToken(credenciales);
    if (!token) {
      return [];
    }
    const params = new URLSearchParams({
      IpConexion: credenciales.ipConexion,
      BdConexion: 'bd',
      PortConexion: String(credenciales.puerto),
      Usuario: credenciales.usuario,
      PasswordUsu: credenciales.password,
    });
    const datos = await this.pedirJson('GET', `Usuarios/obtener-empresas?${params.toString()}`, {
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
    });
    const lista = extraerLista(datos);
    return lista
      .map((fila) => {
        const item = fila as Record<string, unknown>;
        return {
          cod: String(item.Empresa ?? item.cod ?? item.codigo ?? item.Codigo ?? '').trim(),
          nombre: String(item.Nombre_Empresa ?? item.nombre ?? item.Nombre ?? item.Descripcion ?? '').trim(),
          sede: String(item.NombreComercial ?? item.sede ?? item.Sede ?? '').trim(),
        };
      })
      .filter((item) => item.cod || item.nombre);
  }

  private async obtenerToken(credenciales: CredencialesEsculapio): Promise<string | null> {
    const respuesta = await this.enviar('POST', 'authtoken/tokenjwt', {
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        Ip_Conexion: credenciales.ipConexion,
        Username: credenciales.usuario,
        PassWordUsu: credenciales.password,
      }),
    });
    if (respuesta.status === 401 || respuesta.status === 403) {
      return null;
    }
    if (respuesta.status < 200 || respuesta.status >= 300) {
      const detalle = redactarSecretos(respuesta.texto).slice(0, 300);
      throw new Error(`Esculapio respondió ${respuesta.status} en authtoken/tokenjwt: ${detalle}`);
    }
    let cuerpo: unknown;
    try {
      cuerpo = JSON.parse(respuesta.texto);
    } catch {
      throw new Error('Esculapio no devolvió JSON válido en authtoken/tokenjwt.');
    }
    const objeto = (cuerpo && typeof cuerpo === 'object' ? cuerpo : {}) as Record<string, unknown>;
    const token = objeto.token ?? objeto.Token;
    return typeof token === 'string' && token.trim() ? token.trim() : null;
  }

  private async pedirJson(
    metodo: 'GET' | 'POST',
    ruta: string,
    opciones?: { headers?: Record<string, string>; body?: string },
  ): Promise<unknown> {
    const respuesta = await this.enviar(metodo, ruta, opciones);
    if (respuesta.status < 200 || respuesta.status >= 300) {
      const detalle = redactarSecretos(respuesta.texto).slice(0, 300);
      throw new Error(`Esculapio respondió ${respuesta.status} en ${ruta.split('?')[0]}: ${detalle}`);
    }
    try {
      return JSON.parse(respuesta.texto) as unknown;
    } catch {
      throw new Error(`Esculapio no devolvió JSON válido en ${ruta.split('?')[0]}.`);
    }
  }

  private async enviar(
    metodo: 'GET' | 'POST',
    ruta: string,
    opciones?: { headers?: Record<string, string>; body?: string },
  ): Promise<RespuestaHttp> {
    const url = new URL(ruta, this.baseNormalizada);
    const esHttps = url.protocol === 'https:';
    const headers: Record<string, string> = { ...(opciones?.headers ?? {}) };
    if (this.apiKey) {
      headers['X-Api-Key'] = this.apiKey;
    }
    if (opciones?.body) {
      headers['Content-Length'] = String(Buffer.byteLength(opciones.body));
    }

    return new Promise<RespuestaHttp>((resolve, reject) => {
      const req = (esHttps ? httpsRequest : httpRequest)(
        url,
        {
          method: metodo,
          headers,
          timeout: 10_000,
          ...(esHttps ? { rejectUnauthorized: !this.insecureTls } : {}),
        },
        (res) => {
          const chunks: Buffer[] = [];
          res.on('data', (chunk: Buffer) => chunks.push(chunk));
          res.on('end', () => {
            resolve({
              status: res.statusCode ?? 0,
              texto: Buffer.concat(chunks).toString('utf8'),
            });
          });
        },
      );

      req.on('timeout', () => {
        req.destroy(new Error('tiempo de espera agotado'));
      });
      req.on('error', (error: Error) => {
        const mensaje = redactarSecretos(error.message);
        reject(new Error(`No se pudo consultar Esculapio (${ruta.split('?')[0]}): ${mensaje}`));
      });

      if (opciones?.body) {
        req.write(opciones.body);
      }
      req.end();
    });
  }
}

function normalizarBaseApi(base: string): string {
  const sinEspacios = base.trim().replace(/\/+$/, '');
  const sinUsuarios = sinEspacios.replace(/\/Usuarios$/i, '');
  return `${sinUsuarios}/`;
}

function extraerLista(datos: unknown): unknown[] {
  if (Array.isArray(datos)) {
    return datos;
  }
  if (datos && typeof datos === 'object') {
    const obj = datos as Record<string, unknown>;
    for (const clave of ['data', 'Data', 'Empresas', 'empresas', 'result', 'Result', 'items', 'Items']) {
      if (Array.isArray(obj[clave])) {
        return obj[clave] as unknown[];
      }
    }
  }
  return [];
}

export function crearEsculapio(entorno: Entorno): EsculapioClient {
  if (entorno.esculapioMode === 'real') {
    return new EsculapioReal(entorno.esculapioBaseUrl, entorno.esculapioInsecureTls, entorno.esculapioApiKey);
  }
  return new EsculapioMock();
}
