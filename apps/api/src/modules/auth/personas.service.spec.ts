import { AccesosEsculapioService } from './accesos-esculapio.service';
import { PersonasService } from './personas.service';

const CCM = { servidor: 'Campbell', cod: 'CCM' };
const C30 = { servidor: 'Campbell', cod: 'C30' };
const SUPER = { id: 'super', superAdmin: true };
const DE_CCM = { id: 'admin-ccm', alcance: [CCM] };

type Datos = {
  destino?: { superAdmin: boolean };
  visible?: boolean;
  existe?: boolean;
  previas?: { servidor: string; empresaCod: string }[];
  ingresos?: { servidor: string; cod: string }[];
};

function armar({ destino, visible = true, existe = false, previas = [], ingresos = [] }: Datos = {}) {
  const creadas: Record<string, unknown>[] = [];
  const empresas: { servidor: string; empresaCod: string }[] = [];
  const nada = async () => ({});
  const prisma = {
    usuario: {
      findUnique: async () => destino ?? { superAdmin: false },
      count: async () => (visible ? 1 : 0),
      findFirst: async (args: { select: Record<string, unknown> }) =>
        args.select.empresasAsignadas
          ? { externa: false, empresasAsignadas: previas, empresasIngreso: ingresos }
          : existe
            ? { id: 'x' }
            : null,
      create: async (args: { data: Record<string, unknown> }) => {
        creadas.push(args.data);
        return { id: 'nueva', nombre: args.data.nombre, rol: args.data.rol };
      },
    },
    catalogoEmpresaEsculapio: {
      findMany: async (args: { where: { OR: typeof CCM[] } }) => args.where.OR.map((fila) => ({ ...fila, sedeId: 's' })),
    },
    tipoPersonal: { findFirst: async () => ({ id: 'tipo' }) },
    historial: { create: nada },
    usuarioServidor: { deleteMany: nada, createMany: nada },
    usuarioEmpresaEsculapio: {
      deleteMany: nada,
      createMany: async (args: { data: typeof empresas }) => empresas.push(...args.data),
    },
    $transaction: async (pasos: Promise<unknown>[]) => Promise.all(pasos),
  };
  const accesos = Object.create(AccesosEsculapioService.prototype) as AccesosEsculapioService;
  Object.assign(accesos, { prisma });
  return { servicio: new PersonasService(prisma as never, accesos), accesos, creadas, empresas };
}

const NUEVA = {
  usuario: ' Ana.Perez ',
  nombres: 'ana',
  apellidos: 'perez',
  rol: 'TECNICO' as const,
  niveles: ['N1'],
  empresas: [CCM],
};

describe('a quién puede cambiar cada administrador', () => {
  it('nadie cambia a un super administrador, ni otro super', async () => {
    const { servicio } = armar({ destino: { superAdmin: true } });
    await expect(servicio.exigirGestion(SUPER, 'x')).rejects.toMatchObject({ status: 403 });
  });

  it('un administrador no se cambia a sí mismo', async () => {
    await expect(armar().servicio.exigirGestion(DE_CCM, DE_CCM.id)).rejects.toMatchObject({ status: 403 });
  });

  it('a una persona de otra sede no la encuentra', async () => {
    const { servicio } = armar({ visible: false });
    await expect(servicio.exigirGestion(DE_CCM, 'x')).rejects.toMatchObject({ status: 404 });
    await expect(servicio.exigirGestion(SUPER, 'x')).resolves.toBeUndefined();
  });

  it('solo el super administrador nombra administradores', () => {
    const { servicio } = armar();
    expect(() => servicio.exigirRol(DE_CCM, 'ADMINISTRADOR')).toThrow();
    expect(() => servicio.exigirRol(DE_CCM, 'TECNICO')).not.toThrow();
    expect(() => servicio.exigirRol(SUPER, 'ADMINISTRADOR')).not.toThrow();
    expect(() => servicio.exigirRol(SUPER, 'OTRO')).toThrow();
  });
});

describe('nueva persona', () => {
  it('queda lista con su rol, niveles y empresas', async () => {
    const { servicio, creadas } = armar();
    await servicio.crear(DE_CCM, NUEVA);
    expect(creadas[0]).toMatchObject({
      usuarioEsculapio: 'ana.perez',
      servidorEsculapio: 'Campbell',
      rol: 'TECNICO',
      estadoAprobacion: 'APROBADO',
      sedeId: 's',
      niveles: { create: [{ nivel: 'N1' }] },
      empresasAsignadas: { create: [{ servidor: 'Campbell', empresaCod: 'CCM' }] },
    });
  });

  it('pide al menos una empresa y no acepta la de otra sede', async () => {
    const { servicio, creadas } = armar();
    await expect(servicio.crear(DE_CCM, { ...NUEVA, empresas: [] })).rejects.toMatchObject({ status: 400 });
    await expect(servicio.crear(DE_CCM, { ...NUEVA, empresas: [C30] })).rejects.toMatchObject({ status: 403 });
    expect(creadas).toHaveLength(0);
  });

  it('no repite un usuario', async () => {
    await expect(armar({ existe: true }).servicio.crear(SUPER, NUEVA)).rejects.toMatchObject({ status: 409 });
  });
});

describe('empresas que asigna un administrador de sede', () => {
  it('conserva las que la persona tiene con otro administrador', async () => {
    const { accesos, empresas } = armar({ previas: [{ servidor: 'Campbell', empresaCod: 'C30' }] });
    await accesos.guardarDeSusSedes('x', [CCM], [CCM], 'a');
    expect(empresas.map((fila) => fila.empresaCod)).toEqual(['C30', 'CCM']);
  });

  it('si no tenía nada asignado, conserva las otras con las que ya entró', async () => {
    const { accesos, empresas } = armar({ ingresos: [C30, CCM] });
    await accesos.guardarDeSusSedes('x', [CCM], [CCM], 'a');
    expect(empresas.map((fila) => fila.empresaCod)).toEqual(['C30', 'CCM']);
  });

  it('no puede dejarla sin ninguna, porque sería darle todas', async () => {
    const { accesos } = armar();
    await expect(accesos.guardarDeSusSedes('x', [], [CCM], 'a')).rejects.toMatchObject({ status: 400 });
  });

  it('no puede dar una sede que no maneja', async () => {
    const { accesos } = armar();
    await expect(accesos.guardarDeSusSedes('x', [C30], [CCM], 'a')).rejects.toMatchObject({ status: 400 });
  });
});
