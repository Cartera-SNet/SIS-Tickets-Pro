import { armarCorreo, configCorreo, enviarCorreoReal } from './correo';

describe('correo de avisos', () => {
  afterEach(() => jest.restoreAllMocks());

  it('sin configuración no hay servicio', () => {
    expect(configCorreo({})).toBeNull();
  });

  it('lee SMTP y da prioridad a Resend', () => {
    expect(configCorreo({ SMTP_HOST: 'smtp.x.co', SMTP_FROM: 'a@x.co' })).toMatchObject({ tipo: 'smtp', puerto: 587 });
    expect(configCorreo({ SMTP_HOST: 'smtp.x.co', SMTP_FROM: 'a@x.co', RESEND_API_KEY: 'k' })).toMatchObject({
      tipo: 'resend',
    });
  });

  it('incluye el enlace completo y escapa el texto', () => {
    const { texto, html } = armarCorreo({ para: 'a@b.c', asunto: 'Hola', cuerpo: '<b>x</b>', enlace: '/actas/1' }, 'https://sis.co/');
    expect(texto).toContain('https://sis.co/actas/1');
    expect(html).toContain('&lt;b&gt;x&lt;/b&gt;');
  });

  it('envía por Resend y falla si el servicio rechaza', async () => {
    const llamada = jest.spyOn(global, 'fetch').mockResolvedValueOnce(new Response('{}', { status: 200 }));
    const config = { tipo: 'resend' as const, clave: 'k', desde: 'a@x.co' };
    await enviarCorreoReal(config, { para: 'b@x.co', asunto: 'A', cuerpo: 'C' });
    expect(llamada).toHaveBeenCalledWith('https://api.resend.com/emails', expect.objectContaining({ method: 'POST' }));
    llamada.mockResolvedValueOnce(new Response('{}', { status: 422 }));
    await expect(enviarCorreoReal(config, { para: 'b@x.co', asunto: 'A', cuerpo: 'C' })).rejects.toThrow('422');
  });
});
