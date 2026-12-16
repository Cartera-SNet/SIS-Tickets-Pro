// Las actas arrastran el generador de PDF (ESM), que aquí no hace falta.
jest.mock('../actas/actas.module', () => ({ ActasService: class {} }));

import { PreventivoService } from './preventivo.service';

describe('órdenes vencidas: cada administrador recibe solo lo suyo', () => {
  it('agrupa por empresa y avisa a quien corresponde', async () => {
    const avisos: { usuarios: string[]; cuerpo: string }[] = [];
    const prisma = {
      ordenPreventiva: {
        findMany: async () => [
          { id: 'o1', numero: 'PV-1', equipo: { sedeId: 's1' } },
          { id: 'o2', numero: 'PV-2', equipo: { sedeId: 's2' } },
        ],
        updateMany: async () => ({ count: 2 }),
      },
    };
    const avisosService = {
      // El grupo (g) recibe todo; el administrador de la empresa externa solo lo de su sede.
      idsAdministradores: async (_excluir: string[], sedeId: string) => (sedeId === 's2' ? ['g', 'ext2'] : ['g']),
      avisar: async (datos: { usuarios: string[]; cuerpo: string }) => void avisos.push(datos),
    };
    const servicio = new PreventivoService(prisma as never, {} as never, avisosService as never);
    expect(await servicio.vencer()).toEqual({ vencidas: 2 });
    const cuerpoDe = (id: string) => avisos.find((aviso) => aviso.usuarios[0] === id)?.cuerpo;
    expect(cuerpoDe('g')).toBe('PV-1, PV-2');
    expect(cuerpoDe('ext2')).toBe('PV-2');
  });
});
