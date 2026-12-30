export type ServidorEsculapio = {
  $id: string;
  Descripcion: string;
  Ip_Conexion: string;
  Puerto: number;
  Usuario: string;
};

export type EmpresaEsculapio = {
  cod: string;
  nombre: string;
  sede: string;
};

export type CredencialesEsculapio = {
  ipConexion: string;
  usuario: string;
  password: string;
  puerto: number;
};

export interface EsculapioClient {
  readonly modo: 'mock' | 'real';
  obtenerServidores(): Promise<ServidorEsculapio[]>;
  obtenerEmpresas(credenciales: CredencialesEsculapio): Promise<EmpresaEsculapio[]>;
}

export interface WhatsAppProvider {
  readonly modo: 'mock' | 'real';
  enviarTexto(destino: string, texto: string): Promise<{ id: string }>;
  /** Baja una foto de evidencia. Null si no es JPG/PNG o no se pudo leer. */
  descargarImagen(idMedia: string): Promise<{ mime: 'image/jpeg' | 'image/png'; datos: Buffer } | null>;
}

export type ParteMensaje = { type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } };

export type MensajeLlm = { role: 'system' | 'user' | 'assistant'; content: string | ParteMensaje[] };

export interface LlmProvider {
  readonly modo: 'mock' | 'real';
  chat(mensajes: MensajeLlm[], herramientas: string[]): Promise<{ content: string; toolCalls: [] }>;
}

export interface GoogleAuthProvider {
  readonly modo: 'mock' | 'real';
  urlAutorizacion(state: string, codeChallenge: string, loginHint?: string): string;
  /** Cambia el código que devuelve Google por el correo y el nombre de la persona. */
  intercambiarCodigo(
    codigo: string | undefined,
    codeVerifier: string,
  ): Promise<{ correo: string; nombre: string | null }>;
}
