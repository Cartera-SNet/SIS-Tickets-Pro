import { dondeSinAsignar, ordenDeBandeja } from './bandeja';
import type { Principal } from '../auth/reglas-acceso';
import { TicketsService } from './tickets.service';

const ADMIN = { id: 'a', rol: 'ADMINISTRADOR', sedeId: null, niveles: [] } as never;
const UUID = '11111111-1111-4111-8111-111111111111';

const SIN_CANCELADOS = [{ estado: { not: 'CANCELADO' } }];

function montar(prisma: object) {
  return new TicketsService(prisma as never, {} as never, {} as never, {} as never, {} as never);
}

describe('bandeja por páginas', () => {
  it('filtra en el servidor y trae los totales', async () => {
    const findMany = jest.fn(async () => []);
    const count = jest.fn(async () => 45);
    const servicio = montar({ ticket: { findMany, count } });
    const respuesta = await servicio.listar(ADMIN, 20, undefined, { ver: 'sin-asignar', pagina: 2 });
    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({ skip: 20, take: 20, where: { AND: [{ deletedAt: null, AND: SIN_CANCELADOS }, dondeSinAsignar()] } }),
    );
    expect(respuesta).toMatchObject({ total: 45, pagina: 2, conteos: { todos: 45, 'sin-asignar': 45 } });
  });

  it('una página de más vuelve a la última', async () => {
    const servicio = montar({ ticket: { findMany: async () => [], count: async () => 21 } });
    expect(await servicio.listar(ADMIN, 20, undefined, { pagina: 9 })).toMatchObject({ pagina: 2 });
  });

  it('«Mis tickets» no amplía lo que ve un solicitante', async () => {
    const findMany = jest.fn(async () => []);
    const servicio = montar({ ticket: { findMany } });
    await servicio.listar({ id: 's', rol: 'SOLICITANTE', sedeId: null, niveles: [] }, 20, undefined, { ver: 'mios' });
    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { AND: [{ deletedAt: null, solicitanteId: 's', AND: SIN_CANCELADOS }, { OR: [{ responsableId: 's' }, { solicitanteId: 's' }] }] },
      }),
    );
  });

  it('los cancelados solo salen cuando un administrador filtra por ese estado', async () => {
    const findMany = jest.fn(async (_consulta: { where: unknown }) => []);
    const servicio = montar({ ticket: { findMany } });
    await servicio.listar(ADMIN, 20, undefined, { estado: 'CANCELADO' });
    expect(JSON.stringify(findMany.mock.calls[0]?.[0].where)).not.toContain('"not":"CANCELADO"');
    const solicitante: Principal = { id: 's', rol: 'SOLICITANTE', sedeId: null, niveles: [] };
    await servicio.listar(solicitante, 20, undefined, { estado: 'CANCELADO' });
    expect(JSON.stringify(findMany.mock.calls[1]?.[0].where)).toContain('"not":"CANCELADO"');
  });

  it('un administrador de una sede solo recibe los tickets de esa sede', async () => {
    const findMany = jest.fn(async (_consulta: { where: unknown }) => []);
    const servicio = montar({ ticket: { findMany } });
    await servicio.listar(
      { id: 'b', rol: 'ADMINISTRADOR', sedeId: null, niveles: [], alcance: [{ servidor: 'Campbell', cod: 'CCM' }] },
      20,
    );
    expect(JSON.stringify(findMany.mock.calls[0]?.[0].where)).toContain(
      '"OR":[{"empresaServidor":"Campbell","empresaCod":"CCM"}]',
    );
  });

  it('ignora columnas de orden desconocidas', () => {
    expect(ordenDeBandeja('toString')).toEqual([{ fechaCreacion: 'desc' }, { id: 'desc' }]);
    expect(ordenDeBandeja('nivel', 'desc')[0]).toEqual({ nivel: 'desc' });
  });

  it('Asignación usa la misma regla de sin asignar', async () => {
    const findMany = jest.fn(async () => []);
    const servicio = montar({ ticket: { findMany }, usuario: { findMany: async () => [] } });
    await servicio.carga(ADMIN, UUID);
    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { deletedAt: null, ...dondeSinAsignar(), sedeId: UUID } }),
    );
  });
});

describe('acciones según el estado', () => {
  const conEstado = (estado: string) => {
    const update = jest.fn();
    const servicio = montar({
      ticket: { findFirst: async () => ({ id: 't', estado, nivel: 'N1', historial: [] }), update },
    });
    return { servicio, update };
  };

  it.each(['CERRADO', 'DESCARTADO', 'VALIDACION', 'PENDIENTE_DE_FIRMA'])('no se escala un ticket %s', async (estado) => {
    const { servicio, update } = conEstado(estado);
    await expect(servicio.escalar(ADMIN, 't', { nivelDestino: 'N2', responsableId: UUID })).rejects.toMatchObject({
      status: 409,
    });
    expect(update).not.toHaveBeenCalled();
  });

  it('no se cancela por el cambio de estado, porque pide motivo', async () => {
    await expect(conEstado('EN_PROCESO').servicio.cambiarEstado(ADMIN, 't', 'CANCELADO', {})).rejects.toMatchObject({
      status: 409,
    });
  });

  it('no se asigna un ticket cerrado', async () => {
    await expect(conEstado('CERRADO').servicio.asignar(ADMIN, 't', UUID)).rejects.toMatchObject({ status: 409 });
  });

  it('la gestión no cierra ni reabre tickets', async () => {
    await expect(conEstado('VALIDACION').servicio.cambiarEstado(ADMIN, 't', 'CERRADO', {})).rejects.toMatchObject({
      status: 409,
    });
    await expect(conEstado('CERRADO').servicio.cambiarEstado(ADMIN, 't', 'REABIERTO', {})).rejects.toMatchObject({
      status: 409,
    });
  });
});
