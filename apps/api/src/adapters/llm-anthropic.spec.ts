import { LlmAnthropic, LlmReal, crearLlm } from './proveedores';
import type { Entorno } from '../config/entorno';

const entorno = {
  llmMode: 'real',
  llmProveedor: 'anthropic',
  llmApiKey: 'clave-de-prueba',
  llmModel: 'modelo-x',
  llmBaseUrl: null,
} as Entorno;

describe('LlmAnthropic', () => {
  afterEach(() => jest.restoreAllMocks());

  it('se elige con LLM_PROVIDER=anthropic y no pide LLM_BASE_URL', () => {
    expect(crearLlm(entorno)).toBeInstanceOf(LlmAnthropic);
    expect(crearLlm({ ...entorno, llmProveedor: 'openai' })).toBeInstanceOf(LlmReal);
  });

  it('manda la clave en x-api-key, el sistema aparte y la imagen como base64', async () => {
    const enviado: { url: string; cabeceras: Record<string, string>; cuerpo: Record<string, unknown> }[] = [];
    jest.spyOn(globalThis, 'fetch').mockImplementation((async (url: string, opciones?: RequestInit) => {
      enviado.push({
        url: String(url),
        cabeceras: opciones?.headers as Record<string, string>,
        cuerpo: JSON.parse(String(opciones?.body)),
      });
      return new Response(
        JSON.stringify({
          content: [
            { type: 'text', text: 'Hola' },
            { type: 'text', text: 'listo' },
          ],
        }),
        { status: 200 },
      );
    }) as typeof fetch);
    const respuesta = await new LlmAnthropic('clave-de-prueba', 'modelo-x').chat(
      [
        { role: 'system', content: 'Eres ASIS.' },
        { role: 'assistant', content: 'saludo viejo que no debe ir primero' },
        {
          role: 'user',
          content: [
            { type: 'text', text: 'Mira esto' },
            { type: 'image_url', image_url: { url: 'data:image/png;base64,AAAA' } },
          ],
        },
      ],
      [],
    );
    expect(respuesta.content).toBe('Hola\nlisto');
    const visto = enviado[0];
    expect(visto.url).toBe('https://api.anthropic.com/v1/messages');
    expect(visto.cabeceras['x-api-key']).toBe('clave-de-prueba');
    expect(visto.cabeceras['anthropic-version']).toBeTruthy();
    expect(visto.cuerpo.system).toBe('Eres ASIS.');
    const mensajes = visto.cuerpo.messages as { role: string; content: { type: string }[] }[];
    expect(mensajes).toHaveLength(1);
    expect(mensajes[0].role).toBe('user');
    expect(mensajes[0].content.map((bloque) => bloque.type)).toEqual(['text', 'image']);
  });

  it('si Anthropic rechaza, el error trae el estado y no la clave', async () => {
    jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response('invalid x-api-key sk-ant-usr-SECRETO123', { status: 401 }));
    await expect(
      new LlmAnthropic('clave-de-prueba', 'modelo-x').chat([{ role: 'user', content: 'hola' }], []),
    ).rejects.toThrow(/401(?!.*SECRETO)/);
  });

  it('sin clave o sin modelo no sale a la red', async () => {
    const espia = jest.spyOn(globalThis, 'fetch');
    await expect(new LlmAnthropic(null, 'modelo-x').chat([{ role: 'user', content: 'hola' }], [])).rejects.toThrow(
      'no está configurado',
    );
    expect(espia).not.toHaveBeenCalled();
  });
});
