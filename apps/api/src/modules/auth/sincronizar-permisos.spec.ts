import { PERMISOS_POR_ROL } from '@sis/shared';
import { sincronizarPermisos } from './sincronizar-permisos';

describe('sincronizar permisos de los roles', () => {
  it('pide agregar todos los permisos del código sin duplicar los que ya existen', async () => {
    let recibido: { data: { rol: string; permiso: string }[]; skipDuplicates: boolean } | null = null;
    const agregados = await sincronizarPermisos({
      rolPermiso: {
        createMany: async (args) => {
          recibido = args;
          return { count: 1 };
        },
      },
    });
    expect(agregados).toBe(1);
    expect(recibido!.skipDuplicates).toBe(true);
    const total = Object.values(PERMISOS_POR_ROL).reduce((suma, lista) => suma + lista.length, 0);
    expect(recibido!.data).toHaveLength(total);
  });

  it('solo el administrador puede cancelar tickets', () => {
    expect(PERMISOS_POR_ROL.ADMINISTRADOR).toContain('tickets.cancelar');
    expect(PERMISOS_POR_ROL.TECNICO).not.toContain('tickets.cancelar');
    expect(PERMISOS_POR_ROL.SOLICITANTE).not.toContain('tickets.cancelar');
  });
});
