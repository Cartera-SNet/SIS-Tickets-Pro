import type { Entorno } from '../config/entorno';
import type { GoogleAuthProvider, LlmProvider, MensajeLlm, WhatsAppProvider } from './contratos';

export class WhatsAppMock implements WhatsAppProvider {
  readonly modo = 'mock' as const;

  async enviarTexto(destino: string, texto: string): Promise<{ id: string }> {
    if (!destino || !texto) {
      throw new Error('El mensaje de WhatsApp necesita destino y texto.');
    }
    return { id: `mock-${destino.length}-${texto.length}` };
  }

  async descargarImagen(idMedia: string): Promise<{ mime: 'image/jpeg' | 'image/png'; datos: Buffer } | null> {
    if (!idMedia) return null;
    return { mime: 'image/jpeg', datos: Buffer.from('/9j/4AAQSkZJRg==', 'base64') };
  }
}

export class WhatsAppReal implements WhatsAppProvider {
  readonly modo = 'real' as const;

  constructor(
    private readonly token: string | null,
    private readonly phoneNumberId: string | null,
  ) {}

  async enviarTexto(destino: string, texto: string): Promise<{ id: string }> {
    if (!this.token || !this.phoneNumberId) {
      throw new Error('WhatsApp real no está configurado.');
    }
    const controlador = new AbortController();
    const temporizador = setTimeout(() => controlador.abort(), 10_000);
    try {
      const respuesta = await fetch(`https://graph.facebook.com/v21.0/${this.phoneNumberId}/messages`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          to: destino,
          type: 'text',
          text: { body: texto },
        }),
        signal: controlador.signal,
      });
      if (!respuesta.ok) {
        throw new Error(`WhatsApp respondió ${respuesta.status}`);
      }
      const cuerpo = (await respuesta.json()) as { messages?: { id: string }[] };
      return { id: cuerpo.messages?.[0]?.id ?? 'sin-id' };
    } finally {
      clearTimeout(temporizador);
    }
  }

  async descargarImagen(idMedia: string): Promise<{ mime: 'image/jpeg' | 'image/png'; datos: Buffer } | null> {
    if (!this.token || !idMedia) return null;
    const controlador = new AbortController();
    const temporizador = setTimeout(() => controlador.abort(), 15_000);
    try {
      const meta = await fetch(`https://graph.facebook.com/v21.0/${encodeURIComponent(idMedia)}`, {
        headers: { Authorization: `Bearer ${this.token}` },
        signal: controlador.signal,
      });
      if (!meta.ok) return null;
      const cuerpo = (await meta.json()) as { url?: string; mime_type?: string; file_size?: number };
      const mime = cuerpo.mime_type === 'image/png' ? 'image/png' : cuerpo.mime_type === 'image/jpeg' ? 'image/jpeg' : null;
      if (!mime || !cuerpo.url?.startsWith('https://')) return null;
      if (typeof cuerpo.file_size === 'number' && cuerpo.file_size > 2_500_000) return null;
      const archivo = await fetch(cuerpo.url, {
        headers: { Authorization: `Bearer ${this.token}` },
        signal: controlador.signal,
      });
      if (!archivo.ok) return null;
      const datos = Buffer.from(await archivo.arrayBuffer());
      if (datos.length === 0 || datos.length > 2_500_000) return null;
      return { mime, datos };
    } catch {
      return null;
    } finally {
      clearTimeout(temporizador);
    }
  }
}

export class LlmMock implements LlmProvider {
  readonly modo = 'mock' as const;

  async chat(): Promise<{ content: string; toolCalls: [] }> {
    return {
      content: 'Puedo orientarte con los artículos publicados. Si no alcanza, te paso con un analista.',
      toolCalls: [],
    };
  }
}

export class LlmReal implements LlmProvider {
  readonly modo = 'real' as const;

  constructor(
    private readonly baseUrl: string | null,
    private readonly apiKey: string | null,
    private readonly model: string | null,
  ) {}

  async chat(mensajes: MensajeLlm[], _herramientas: string[]): Promise<{ content: string; toolCalls: [] }> {
    if (!this.baseUrl || !this.apiKey || !this.model) {
      throw new Error('El modelo de IA real no está configurado.');
    }
    const controlador = new AbortController();
    const temporizador = setTimeout(() => controlador.abort(), 45_000);
    try {
      // Ruta relativa: respeta el "/v1" (u otro prefijo) de LLM_BASE_URL.
      const respuesta = await fetch(new URL('chat/completions', asegurarBarra(this.baseUrl)), {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ model: this.model, messages: mensajes }),
        signal: controlador.signal,
      });
      if (!respuesta.ok) {
        const detalle = (await respuesta.text().catch(() => '')).replace(/\b(sk|key)-[\w*-]+/gi, '***').slice(0, 300);
        throw new Error(`El modelo respondió ${respuesta.status}. ${detalle}`.trim());
      }
      const cuerpo = (await respuesta.json()) as {
        choices?: { message?: { content?: string } }[];
      };
      return { content: cuerpo.choices?.[0]?.message?.content ?? '', toolCalls: [] };
    } finally {
      clearTimeout(temporizador);
    }
  }
}

/** Convierte una imagen «data:image/…;base64,…» al bloque que pide la API de Claude. */
function bloqueImagen(
  url: string,
): { type: 'image'; source: { type: 'base64'; media_type: string; data: string } } | null {
  const partes = /^data:(image\/(?:jpeg|png));base64,([A-Za-z0-9+/]+=*)$/.exec(url);
  return partes ? { type: 'image', source: { type: 'base64', media_type: partes[1], data: partes[2] } } : null;
}

/** Claude (Anthropic) con su API de mensajes. Entiende texto e imágenes (pantalla). */
export class LlmAnthropic implements LlmProvider {
  readonly modo = 'real' as const;

  constructor(
    private readonly apiKey: string | null,
    private readonly model: string | null,
    private readonly baseUrl: string | null = null,
  ) {}

  async chat(mensajes: MensajeLlm[], _herramientas: string[]): Promise<{ content: string; toolCalls: [] }> {
    if (!this.apiKey || !this.model) {
      throw new Error('El modelo de IA real no está configurado.');
    }
    const sistema = mensajes
      .filter((mensaje) => mensaje.role === 'system')
      .map((mensaje) => (typeof mensaje.content === 'string' ? mensaje.content : ''))
      .filter(Boolean)
      .join('\n\n');
    const conversacion: { role: 'user' | 'assistant'; content: unknown }[] = [];
    for (const mensaje of mensajes) {
      if (mensaje.role === 'system') continue;
      const contenido =
        typeof mensaje.content === 'string'
          ? mensaje.content
          : mensaje.content.flatMap((parte): unknown[] => {
              if (parte.type === 'text') return [{ type: 'text', text: parte.text }];
              const imagen = bloqueImagen(parte.image_url.url);
              return imagen ? [imagen] : [];
            });
      // La conversación debe empezar con quien escribe.
      if (conversacion.length === 0 && mensaje.role === 'assistant') continue;
      conversacion.push({ role: mensaje.role, content: contenido });
    }
    const controlador = new AbortController();
    const temporizador = setTimeout(() => controlador.abort(), 45_000);
    try {
      const respuesta = await fetch(
        new URL('messages', asegurarBarra(this.baseUrl ?? 'https://api.anthropic.com/v1/')),
        {
          method: 'POST',
          headers: {
            'x-api-key': this.apiKey,
            'anthropic-version': '2023-06-01',
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            model: this.model,
            max_tokens: 500,
            ...(sistema ? { system: sistema } : {}),
            messages: conversacion,
          }),
          signal: controlador.signal,
        },
      );
      if (!respuesta.ok) {
        const detalle = (await respuesta.text().catch(() => '')).replace(/\b(sk|key)-[\w*-]+/gi, '***').slice(0, 300);
        throw new Error(`El modelo respondió ${respuesta.status}. ${detalle}`.trim());
      }
      const cuerpo = (await respuesta.json()) as { content?: { type: string; text?: string }[] };
      const texto = (cuerpo.content ?? [])
        .filter((bloque) => bloque.type === 'text' && typeof bloque.text === 'string')
        .map((bloque) => bloque.text)
        .join('\n')
        .trim();
      return { content: texto, toolCalls: [] };
    } finally {
      clearTimeout(temporizador);
    }
  }
}

export class GoogleAuthMock implements GoogleAuthProvider {
  readonly modo = 'mock' as const;

  urlAutorizacion(state: string, codeChallenge: string, loginHint?: string): string {
    const params = new URLSearchParams({
      state,
      code_challenge: codeChallenge,
      code_challenge_method: 'S256',
    });
    if (loginHint?.trim()) params.set('login_hint', loginHint.trim().toLowerCase());
    return `http://localhost/mock-google?${params.toString()}`;
  }

  async intercambiarCodigo(): Promise<{ correo: string; nombre: string | null }> {
    return { correo: 'persona.prueba@gmail.com', nombre: 'Persona Prueba' };
  }
}

export class GoogleAuthReal implements GoogleAuthProvider {
  readonly modo = 'real' as const;

  constructor(
    private readonly clientId: string | null,
    private readonly redirectUri: string | null,
    private readonly clientSecret: string | null = null,
  ) {}

  urlAutorizacion(state: string, codeChallenge: string, loginHint?: string): string {
    if (!this.clientId || !this.redirectUri) {
      throw new Error('Google OAuth no está configurado.');
    }
    const params = new URLSearchParams({
      client_id: this.clientId,
      redirect_uri: this.redirectUri,
      response_type: 'code',
      scope: 'openid email profile',
      state,
      code_challenge: codeChallenge,
      code_challenge_method: 'S256',
      // Siempre muestra la lista de cuentas de Google para elegir.
      prompt: 'select_account',
    });
    if (loginHint?.trim()) params.set('login_hint', loginHint.trim().toLowerCase());
    return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
  }

  /**
   * Segundo paso del ingreso con Google: con el código (y el verificador PKCE guardado al iniciar)
   * pide el permiso a Google y consulta quién es la persona. Solo acepta correos verificados por Google.
   */
  async intercambiarCodigo(
    codigo: string | undefined,
    codeVerifier: string,
  ): Promise<{ correo: string; nombre: string | null }> {
    if (!this.clientId || !this.clientSecret || !this.redirectUri) {
      throw new Error(
        'Google OAuth no está configurado: faltan GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET o GOOGLE_REDIRECT_URI.',
      );
    }
    if (!codigo) {
      throw new Error('Google no devolvió el código de autorización.');
    }
    const token = await this.pedirJson('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code: codigo,
        client_id: this.clientId,
        client_secret: this.clientSecret,
        redirect_uri: this.redirectUri,
        grant_type: 'authorization_code',
        code_verifier: codeVerifier,
      }).toString(),
    });
    const acceso = typeof token.access_token === 'string' ? token.access_token : '';
    if (!acceso) {
      throw new Error('Google no entregó el permiso de acceso.');
    }
    const perfil = await this.pedirJson('https://openidconnect.googleapis.com/v1/userinfo', {
      headers: { Authorization: `Bearer ${acceso}` },
    });
    const correo = typeof perfil.email === 'string' ? perfil.email.trim().toLowerCase() : '';
    if (!correo || perfil.email_verified !== true) {
      throw new Error('La cuenta de Google no tiene un correo verificado.');
    }
    return { correo, nombre: typeof perfil.name === 'string' && perfil.name.trim() ? perfil.name.trim() : null };
  }

  private async pedirJson(url: string, opciones: RequestInit): Promise<Record<string, unknown>> {
    const control = new AbortController();
    const temporizador = setTimeout(() => control.abort(), 15_000);
    try {
      const respuesta = await fetch(url, { ...opciones, signal: control.signal });
      const cuerpo = (await respuesta.json().catch(() => ({}))) as Record<string, unknown>;
      if (!respuesta.ok) {
        const motivo = [cuerpo.error, cuerpo.error_description].filter((parte) => typeof parte === 'string').join(': ');
        throw new Error(`Google respondió ${respuesta.status}${motivo ? ` (${motivo})` : ''}.`);
      }
      return cuerpo;
    } finally {
      clearTimeout(temporizador);
    }
  }
}

export function crearWhatsapp(entorno: Entorno): WhatsAppProvider {
  if (entorno.whatsappMode === 'real') {
    return new WhatsAppReal(entorno.whatsappToken, entorno.whatsappPhoneNumberId);
  }
  return new WhatsAppMock();
}

export function crearLlm(entorno: Entorno): LlmProvider {
  if (entorno.llmMode === 'real' && entorno.llmProveedor === 'anthropic') {
    return new LlmAnthropic(entorno.llmApiKey, entorno.llmModel, entorno.llmBaseUrl);
  }
  if (entorno.llmMode === 'real') {
    return new LlmReal(entorno.llmBaseUrl, entorno.llmApiKey, entorno.llmModel);
  }
  return new LlmMock();
}

export function crearGoogle(entorno: Entorno): GoogleAuthProvider {
  if (entorno.googleAuthMode === 'real') {
    return new GoogleAuthReal(entorno.googleClientId, entorno.googleRedirectUri, entorno.googleClientSecret);
  }
  return new GoogleAuthMock();
}

function asegurarBarra(base: string): string {
  return base.endsWith('/') ? base : `${base}/`;
}
