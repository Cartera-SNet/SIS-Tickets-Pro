import type { LlmProvider, MensajeLlm } from '../../adapters/contratos';
import { imagenDesdeBytes, imagenValida, inicioDeDiaYMes, limpiarHistorial, pideAbrirCaso } from './agente-experto';
import { AgenteService } from './agente.service';

const IMAGEN = 'data:image/jpeg;base64,/9j/4AAQSkZJRg==';
const usuario = { id: 'u1', rol: 'SOLICITANTE' };

function montar(opciones: { modo?: 'mock' | 'real'; pantalla?: boolean; usados?: number; falla?: boolean } = {}) {
  const enviados: MensajeLlm[][] = [];
  const llm: LlmProvider = {
    modo: opciones.modo ?? 'real',
    chat: async (mensajes) => {
      enviados.push(mensajes);
      if (opciones.falla) throw new Error('El modelo respondió 401');
      return { content: 'Revisa el cable de red.', toolCalls: [] };
    },
  };
  const prisma = {
    configuracion: { findMany: async () => [], findUnique: async () => null },
    baseConocimiento: { findFirst: async () => null },
    conversacionIa: { count: async () => opciones.usados ?? 0, create: jest.fn(), findMany: async () => [] },
    escalamiento: { findFirst: async () => null },
  };
  const servicio = new AgenteService(prisma as never, {} as never, llm, { pantalla: opciones.pantalla ?? false });
  return { servicio, enviados };
}

describe('experto en TI', () => {
  it('envía la foto de evidencia aunque mostrar pantalla esté apagado', async () => {
    const { servicio, enviados } = montar({ pantalla: false });
    await servicio.conversarWeb(usuario, { texto: 'la impresora no imprime', imagen: IMAGEN });
    expect(JSON.stringify(enviados[0])).toContain('image_url');
  });

  it('con datos de paciente no envía la foto al modelo', async () => {
    const { servicio, enviados } = montar();
    const respuesta = await servicio.conversarWeb(usuario, {
      texto: 'el paciente Juan no aparece',
      imagen: IMAGEN,
    });
    expect(respuesta).toContain('paciente');
    expect(enviados).toHaveLength(0);
  });

  it('sin modelo pide que describan la foto', async () => {
    const { servicio, enviados } = montar({ modo: 'mock' });
    const respuesta = await servicio.atenderFoto(usuario, '', { mime: 'image/jpeg', datos: Buffer.from('/9j/4AAQSkZJRg==', 'base64') });
    expect(respuesta).toContain('Recibí la foto');
    expect(enviados).toHaveLength(0);
    expect(imagenDesdeBytes('image/gif', Buffer.from('abc'))).toBeNull();
  });

  it('no manda datos de pacientes al modelo, ni en el mensaje ni en el historial', async () => {
    const { servicio, enviados } = montar();
    await servicio.conversarWeb(usuario, { texto: 'el paciente Juan no aparece' });
    expect(enviados).toHaveLength(0);
    await servicio.conversarWeb(usuario, {
      texto: 'sigue sin internet',
      historial: [{ lado: 'usuario', texto: 'la cédula es 123' }],
    });
    expect(JSON.stringify(enviados[0])).not.toContain('123');
  });

  it('avisa con claridad cuando el modelo falla o se llega al tope', async () => {
    const salida = jest.spyOn(process.stdout, 'write').mockReturnValue(true);
    expect(await montar({ falla: true }).servicio.conversarWeb(usuario, { texto: 'no hay red' })).toContain('Abrir un caso');
    expect(String(salida.mock.calls[0]?.[0])).toContain('agente_ia_sin_respuesta');
    salida.mockRestore();
    const lleno = montar({ usados: 5000 });
    expect(await lleno.servicio.conversarWeb(usuario, { texto: 'no hay red' })).toContain('límite');
    expect(lleno.enviados).toHaveLength(0);
  });

  it('valida lo que llega del navegador', () => {
    expect(imagenValida(IMAGEN)).toBe(true);
    expect(imagenValida('https://ejemplo.com/a.png')).toBe(false);
    expect(limpiarHistorial([{ lado: 'sistema', texto: 'x' }, { lado: 'usuario', texto: 'hola' }])).toHaveLength(1);
    expect(pideAbrirCaso('por favor abre un caso')).toBe(true);
    expect(inicioDeDiaYMes(new Date('2026-12-01T03:00:00Z')).mes.toISOString()).toBe('2026-11-01T05:00:00.000Z');
  });
});
