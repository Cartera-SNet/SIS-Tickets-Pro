import { createTransport } from 'nodemailer';

export type MensajeCorreo = { para: string; asunto: string; cuerpo: string; enlace?: string | null };

export type ConfigCorreo =
  | { tipo: 'resend'; clave: string; desde: string }
  | { tipo: 'smtp'; host: string; puerto: number; usuario: string; clave: string; desde: string };

/** Lee la configuración del correo. Resend (HTTPS) tiene prioridad sobre SMTP. */
export function configCorreo(env: NodeJS.ProcessEnv = process.env): ConfigCorreo | null {
  const desde = (env.SMTP_FROM ?? '').trim() || (env.SMTP_USER ?? '').trim();
  const resend = (env.RESEND_API_KEY ?? '').trim();
  if (resend && desde) return { tipo: 'resend', clave: resend, desde };
  const host = (env.SMTP_HOST ?? '').trim();
  if (!host || !desde) return null;
  return {
    tipo: 'smtp',
    host,
    puerto: Number(env.SMTP_PORT) || 587,
    usuario: (env.SMTP_USER ?? '').trim(),
    clave: env.SMTP_PASSWORD ?? '',
    desde,
  };
}

const escapar = (texto: string) =>
  texto.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function armarCorreo(mensaje: MensajeCorreo, origen = process.env.WEB_ORIGIN ?? 'http://localhost:5173') {
  const url = mensaje.enlace?.startsWith('/') ? `${origen.replace(/\/$/, '')}${mensaje.enlace}` : null;
  const texto = url && !mensaje.cuerpo.includes(url) ? `${mensaje.cuerpo}\n\nAbrir en SIS Tickets: ${url}` : mensaje.cuerpo;
  const boton = url
    ? `<p style="margin-top:24px"><a href="${escapar(url)}" style="background:#1677ff;color:#fff;padding:10px 18px;border-radius:6px;text-decoration:none">Abrir en SIS Tickets</a></p>`
    : '';
  const html = `<div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;color:#1f1f1f"><h2 style="font-size:18px">${escapar(mensaje.asunto)}</h2><p style="white-space:pre-line">${escapar(mensaje.cuerpo)}</p>${boton}</div>`;
  return { texto, html };
}

export async function enviarCorreoReal(config: ConfigCorreo, mensaje: MensajeCorreo): Promise<void> {
  const { texto, html } = armarCorreo(mensaje);
  if (config.tipo === 'resend') {
    const respuesta = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${config.clave}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: config.desde, to: [mensaje.para], subject: mensaje.asunto, text: texto, html }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!respuesta.ok) throw new Error(`El servicio de correo respondió ${respuesta.status}`);
    return;
  }
  const transporte = createTransport({
    host: config.host,
    port: config.puerto,
    secure: config.puerto === 465,
    ...(config.usuario ? { auth: { user: config.usuario, pass: config.clave } } : {}),
    connectionTimeout: 15_000,
    greetingTimeout: 15_000,
    socketTimeout: 20_000,
  });
  try {
    await transporte.sendMail({ from: config.desde, to: mensaje.para, subject: mensaje.asunto, text: texto, html });
  } finally {
    transporte.close();
  }
}
