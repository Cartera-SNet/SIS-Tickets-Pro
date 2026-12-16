// El servicio real de preventivo arrastra el generador de PDF (ESM), que aquí no hace falta.
jest.mock('../preventivo/preventivo.service', () => ({ PreventivoService: class {} }));

import { TareasProgramadasService } from './tareas.service';

function armar(opciones: { dormido?: boolean; fallaPlazos?: boolean } = {}) {
  const llamadas: string[] = [];
  const tickets = {
    revisarPlazos: jest.fn(async () => {
      llamadas.push('plazos');
      if (opciones.fallaPlazos) throw new Error('base caída');
      return { avisos: 0, reabiertos: 0 };
    }),
  };
  const preventivo = {
    vencer: jest.fn(async () => (llamadas.push('vencer'), { vencidas: 0 })),
    generar: jest.fn(async () => (llamadas.push('generar'), { creadas: [] as string[] })),
  };
  const reposo = { estaDormido: () => opciones.dormido ?? false, alDespertarHacer: jest.fn() };
  const servicio = new TareasProgramadasService(tickets as never, preventivo as never, reposo as never);
  return { servicio, llamadas, preventivo };
}

describe('revisiones programadas', () => {
  it('en cada pasada revisa plazos y órdenes vencidas, y crea las órdenes una sola vez al día', async () => {
    const { servicio, llamadas } = armar();
    const lunes = new Date('2026-12-14T15:00:00Z');
    await servicio.ciclo(lunes);
    await servicio.ciclo(new Date('2026-12-14T15:10:00Z'));
    expect(llamadas).toEqual(['plazos', 'vencer', 'generar', 'plazos', 'vencer']);
    await servicio.ciclo(new Date('2026-12-15T15:00:00Z'));
    expect(llamadas.filter((nombre) => nombre === 'generar')).toHaveLength(2);
  });

  it('si la app descansa no toca la base', async () => {
    const { servicio, llamadas } = armar({ dormido: true });
    await servicio.ciclo();
    expect(llamadas).toEqual([]);
  });

  it('si una revisión falla, las demás siguen y no se lanza error', async () => {
    const { servicio, llamadas } = armar({ fallaPlazos: true });
    await expect(servicio.ciclo()).resolves.toBeUndefined();
    expect(llamadas).toEqual(['plazos', 'vencer', 'generar']);
  });
});
