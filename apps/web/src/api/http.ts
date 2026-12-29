export class ErrorHttp extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

function tokenCsrf(): string | null {
  const coincidencia = document.cookie.match(/(?:^|; )sis_csrf=([^;]*)/);
  return coincidencia ? decodeURIComponent(coincidencia[1]) : null;
}

export async function api<T>(ruta: string, opciones: { method?: string; body?: unknown } = {}): Promise<T> {
  const method = opciones.method ?? 'GET';
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (opciones.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (method !== 'GET') {
    const csrf = tokenCsrf();
    if (csrf) {
      headers['x-csrf-token'] = csrf;
    }
  }
  const respuesta = await fetch(ruta, {
    method,
    credentials: 'include',
    headers,
    body: opciones.body !== undefined ? JSON.stringify(opciones.body) : undefined,
  });
  const texto = await respuesta.text();
  const cuerpo = texto ? (JSON.parse(texto) as { error?: { message?: string } }) : null;
  if (!respuesta.ok) {
    throw new ErrorHttp(respuesta.status, cuerpo?.error?.message ?? `La solicitud respondió ${respuesta.status}`);
  }
  return cuerpo as T;
}

/** Descarga un archivo que arma el servidor (por ejemplo el Excel) y lo entrega al navegador. */
export async function descargarArchivo(ruta: string, nombreRespaldo: string): Promise<string> {
  const respuesta = await fetch(ruta, { credentials: 'include' });
  if (!respuesta.ok) {
    let mensaje = `La solicitud respondió ${respuesta.status}`;
    try {
      const cuerpo = (await respuesta.json()) as { error?: { message?: string } };
      mensaje = cuerpo?.error?.message ?? mensaje;
    } catch {
      // la respuesta no era JSON: se queda el mensaje general
    }
    throw new ErrorHttp(respuesta.status, mensaje);
  }
  const nombre = /filename="?([^";]+)"?/i.exec(respuesta.headers.get('Content-Disposition') ?? '')?.[1] ?? nombreRespaldo;
  const direccion = URL.createObjectURL(await respuesta.blob());
  const enlace = document.createElement('a');
  enlace.href = direccion;
  enlace.download = nombre;
  document.body.appendChild(enlace);
  enlace.click();
  enlace.remove();
  window.setTimeout(() => URL.revokeObjectURL(direccion), 10_000);
  return nombre;
}

export function obtenerJson<T>(ruta: string): Promise<T> {
  return api<T>(ruta);
}

export async function prepararCsrf(): Promise<void> {
  await api('/api/auth/csrf');
}

export type Sesion = {
  id: string;
  nombre: string;
  nombres?: string | null;
  apellidos?: string | null;
  /** Verdadero hasta que la persona escribe su nombre completo en el primer ingreso. */
  faltaNombre?: boolean;
  rol: string;
  sedeId?: string | null;
  sedeNombre: string | null;
  /** Código de la empresa elegida al ingresar (el de Esculapio). */
  sedeCodigo?: string | null;
  /** Nombre de esa empresa tal como lo da Esculapio. */
  empresaNombre?: string | null;
  niveles?: string[];
  estadoAprobacion: string;
  permisos: string[];
  faltaPerfil: boolean;
  /** Cuenta de una empresa externa (entra con correo o usuario y clave propia). */
  externa?: boolean;
  /** Ve y maneja todas las empresas. */
  superAdmin?: boolean;
  /** Sedes de Esculapio que maneja un administrador que no es super; vacío o nulo = sin este límite. */
  alcance?: { servidor: string; cod: string }[] | null;
  /** Verdadero si entró con clave temporal y debe crear la suya. */
  debeCambiarClave?: boolean;
  puedeEntrar: boolean;
  celularPermitido: boolean;
  celularVerificado: boolean;
  correoNotificaciones: string | null;
};
