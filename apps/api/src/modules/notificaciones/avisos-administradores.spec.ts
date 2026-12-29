import { AvisosService } from './avisos.service';

const CCM = { servidor: 'Campbell', cod: 'CCM' };
const C30 = { servidor: 'Campbell', cod: 'C30' };

const persona = (id: string, datos: Record<string, unknown> = {}) => ({
  id,
  rol: 'ADMINISTRADOR',
  externa: false,
  superAdmin: false,
  servidoresAsignados: [],
  empresasAsignadas: [],
  empresasIngreso: [],
  ...datos,
});

function armar(filas: unknown[] = [persona('super', { superAdmin: true })]) {
  const consultas: { where: Record<string, unknown> }[] = [];
  const prisma = {
    usuario: {
      findMany: async (consulta: { where: Record<string, unknown> }) => {
        consultas.push(consulta);
        return filas;
      },
    },
  };
  const servicio = new AvisosService(prisma as never, {} as never, {} as never);
  return { servicio, consultas };
}

describe('administradores que reciben los avisos', () => {
  it('sin empresa, solo los super administradores', async () => {
    const { servicio, consultas } = armar();
    await servicio.idsAdministradores();
    expect(consultas[0]!.where.OR).toEqual([{ superAdmin: true }]);
  });

  it('con una empresa externa, también sus administradores', async () => {
    const { servicio, consultas } = armar();
    await servicio.idsAdministradores(['x'], 's1');
    expect(consultas[0]!.where).toMatchObject({ rol: 'ADMINISTRADOR', id: { notIn: ['x'] } });
    expect(consultas[0]!.where.OR).toEqual([{ superAdmin: true }, { externa: true, sedeId: 's1' }]);
  });

  it('con una sede de Esculapio, solo el administrador que la maneja', async () => {
    const { servicio } = armar([
      persona('super', { superAdmin: true }),
      persona('de-ccm', { empresasAsignadas: [{ servidor: 'Campbell', empresaCod: 'CCM' }] }),
      persona('de-c30', { empresasAsignadas: [{ servidor: 'Campbell', empresaCod: 'C30' }] }),
      persona('todo-campbell', { servidoresAsignados: [{ servidor: 'Campbell' }] }),
      persona('entra-ccm', { empresasIngreso: [CCM] }),
      persona('entra-c30', { empresasIngreso: [C30] }),
      persona('sin-nada'),
    ]);
    await expect(servicio.idsAdministradores([], 's1', CCM)).resolves.toEqual([
      'super',
      'de-ccm',
      'todo-campbell',
      'entra-ccm',
    ]);
  });
});
