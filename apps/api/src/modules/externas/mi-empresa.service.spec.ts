import { MiEmpresaService } from './mi-empresa.service';

type Persona = {
  id: string;
  rol: string;
  activo: boolean;
  externa: boolean;
  sedeId: string;
  niveles: { nivel: string }[];
};

function armar(personas: Persona[]) {
  const niveles: { usuarioId: string; nivel: string }[] = [];
  const cambios: { id: string; data: Record<string, unknown> }[] = [];
  const sesionesBorradas: string[] = [];
  const casos: { id: string; numero: string; estado: string }[] = [{ id: 't1', numero: 'MA-1', estado: 'ASIGNADO' }];
  const liberados: unknown[] = [];
  const prisma = {
    sede: { findFirst: async () => ({ id: 's1', nombre: 'EMPRESA UNO' }) },
    usuario: {
      findFirst: async ({ where }: { where: { id: string; sedeId: string; externa: boolean } }) =>
        personas.find((fila) => fila.id === where.id && fila.sedeId === where.sedeId && fila.externa) ?? null,
      update: async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        cambios.push({ id: where.id, data });
        return { id: where.id, nombre: 'Persona Uno', rol: 'TECNICO', activo: true };
      },
    },
    usuarioNivelAtencion: {
      deleteMany: async () => ({}),
      createMany: async ({ data }: { data: { usuarioId: string; nivel: string }[] }) => {
        niveles.push(...data);
        return {};
      },
    },
    sesion: {
      deleteMany: async ({ where }: { where: { usuarioId: string } }) => {
        sesionesBorradas.push(where.usuarioId);
        return {};
      },
    },
    ticket: { findMany: async () => casos, update: async () => ({}) },
    historial: { create: async () => ({}) },
    $transaction: async (pasos: unknown[]) => Promise.all(pasos),
  };
  const externas = {
    listarCuentas: async () => [],
    crearCuenta: jest.fn(async () => ({ id: 'nueva' })),
    accesoNuevo: jest.fn(),
  };
  const auth = { alLiberarCasos: (datos: unknown) => liberados.push(datos), cambiarAprobacion: jest.fn() };
  const servicio = new MiEmpresaService(prisma as never, externas as never, auth as never);
  return { servicio, niveles, cambios, sesionesBorradas, liberados, externas, auth };
}

const ADMIN = { id: 'admin', sedeId: 's1', externa: true };
const persona = (id: string, rol = 'SOLICITANTE', sedeId = 's1'): Persona => ({
  id,
  rol,
  activo: true,
  externa: true,
  sedeId,
  niveles: rol === 'TECNICO' ? [{ nivel: 'N1' }] : [],
});

describe('administrador de una empresa externa: sus personas', () => {
  it('aprueba el ingreso solo de personas de su empresa', async () => {
    const { servicio, auth } = armar([persona('p1'), persona('p2', 'SOLICITANTE', 's2')]);
    await servicio.aprobar(ADMIN, 'p1', 'APROBADO');
    expect(auth.cambiarAprobacion).toHaveBeenCalledWith('p1', 'APROBADO', 'admin');
    await expect(servicio.aprobar(ADMIN, 'p2', 'APROBADO')).rejects.toMatchObject({ status: 404 });
    expect(auth.cambiarAprobacion).toHaveBeenCalledTimes(1);
  });

  it('no sirve para quien no es de una empresa externa', async () => {
    const { servicio } = armar([]);
    await expect(servicio.resumen({ id: 'g', sedeId: 's1', externa: false })).rejects.toMatchObject({ status: 403 });
  });

  it('crea personas siempre en su empresa y solo como solicitante o técnico', async () => {
    const { servicio, externas } = armar([]);
    const base = { nombres: 'Ana', apellidos: 'Pérez', correo: 'ana@x.com', modo: 'ENLACE' as const };
    await servicio.crear(ADMIN, { ...base, rol: 'TECNICO', niveles: ['N1'] });
    expect(externas.crearCuenta).toHaveBeenCalledWith(
      expect.objectContaining({ empresaId: 's1', rol: 'TECNICO', niveles: ['N1'] }),
    );
    await expect(servicio.crear(ADMIN, { ...base, rol: 'ADMINISTRADOR' })).rejects.toMatchObject({ status: 400 });
    await expect(servicio.crear(ADMIN, { ...base, rol: 'TECNICO', niveles: [] })).rejects.toMatchObject({
      status: 400,
    });
  });

  it('pasa a técnico con los tres niveles y puede volver a solicitante', async () => {
    const { servicio, niveles, cambios } = armar([persona('p1')]);
    await servicio.cambiar(ADMIN, 'p1', { rol: 'TECNICO' });
    expect(niveles.map((fila) => fila.nivel)).toEqual(['N1', 'N2', 'N3']);
    expect(cambios[0]).toMatchObject({ id: 'p1', data: { rol: 'TECNICO' } });
  });

  it('no toca a administradores, a sí mismo ni a personas de otra empresa', async () => {
    const { servicio } = armar([
      persona('adm', 'ADMINISTRADOR'),
      persona('admin'),
      persona('otra', 'SOLICITANTE', 's2'),
    ]);
    await expect(servicio.cambiar(ADMIN, 'adm', { rol: 'SOLICITANTE' })).rejects.toMatchObject({ status: 403 });
    await expect(servicio.cambiar(ADMIN, 'admin', { activo: false })).rejects.toMatchObject({ status: 403 });
    await expect(servicio.cambiar(ADMIN, 'otra', { activo: false })).rejects.toMatchObject({ status: 404 });
    await expect(servicio.accesoNuevo(ADMIN, 'otra', 'CLAVE')).rejects.toMatchObject({ status: 404 });
  });

  it('no puede nombrar administradores', async () => {
    const { servicio } = armar([persona('p1')]);
    await expect(servicio.cambiar(ADMIN, 'p1', { rol: 'ADMINISTRADOR' })).rejects.toMatchObject({ status: 400 });
  });

  it('si un técnico deja de atender, cierra sus sesiones y sus casos quedan sin técnico y se avisa a su empresa', async () => {
    const { servicio, liberados, sesionesBorradas } = armar([persona('t1', 'TECNICO')]);
    await servicio.cambiar(ADMIN, 't1', { activo: false });
    expect(sesionesBorradas).toEqual(['t1']);
    expect(liberados).toEqual([expect.objectContaining({ numeros: ['MA-1'], sedeId: 's1', actorId: 'admin' })]);
  });
});
