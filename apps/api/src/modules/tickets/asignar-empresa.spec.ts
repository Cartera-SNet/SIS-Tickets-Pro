import { TicketsService } from './tickets.service';

const ACTOR = { id: 'a', rol: 'ADMINISTRADOR', sedeId: null, niveles: [] } as never;

function armar(tecnico: Record<string, unknown>) {
  const avisos: { titulo: string; usuarios: string[] }[] = [];
  const cambios: Record<string, unknown>[] = [];
  const historial: Record<string, unknown>[] = [];
  const prisma = {
    ticket: {
      findFirst: async () => ({
        id: 't1',
        numero: 'MA-0030',
        titulo: 'No imprime',
        nivel: 'N1',
        estado: 'NUEVO',
        solicitanteId: 's1',
        responsableId: null,
        asisEstado: null,
        sede: { codigoEsculapio: 'C31' },
      }),
      update: async (args: { data: Record<string, unknown> }) => {
        cambios.push(args.data);
      },
    },
    usuario: {
      findFirst: async (args: { where: { id: string } }) =>
        args.where.id === 'a' ? { nombre: 'Admin' } : { id: 'u1', nombre: 'Victor Franco', rol: 'TECNICO', ...tecnico },
    },
    catalogoEmpresaEsculapio: {
      findMany: async () => [
        { servidor: 'CAMPBELL', cod: 'C30', nombre: 'Fundacion Campbell' },
        { servidor: 'CAMPBELL', cod: 'C31', nombre: 'Clinica Norte' },
      ],
    },
    historial: {
      create: async (args: { data: Record<string, unknown> }) => {
        historial.push(args.data);
      },
    },
  };
  const avisador = {
    avisar: async (datos: { titulo: string; usuarios: string[] }) => {
      avisos.push(datos);
    },
  };
  const tiempo = { emitir: () => undefined, emitirTicket: () => undefined };
  const servicio = new TicketsService(prisma as never, avisador as never, tiempo as never, {} as never, {} as never);
  return { servicio, avisos, cambios, historial };
}

const DOS_EMPRESAS = {
  niveles: [{ nivel: 'N1' }],
  servidoresAsignados: [],
  empresasAsignadas: [
    { servidor: 'CAMPBELL', empresaCod: 'C30' },
    { servidor: 'CAMPBELL', empresaCod: 'C31' },
  ],
};

describe('asignar eligiendo la empresa del técnico', () => {
  it('guarda la empresa elegida, la anota en el historial y se la dice al técnico', async () => {
    const { servicio, avisos, cambios, historial } = armar(DOS_EMPRESAS);
    const respuesta = await servicio.asignar(ACTOR, 't1', 'u1', { servidor: 'CAMPBELL', cod: 'C30' });
    expect(cambios[0]).toMatchObject({
      empresaAtencionServidor: 'CAMPBELL',
      empresaAtencionCod: 'C30',
      empresaAtencionNombre: 'Fundacion Campbell',
    });
    expect(historial[0]).toMatchObject({ datosNuevos: { empresa: 'C30 - Fundacion Campbell' } });
    expect(avisos[0]).toMatchObject({
      usuarios: ['u1'],
      titulo: 'Tienes el ticket MA-0030 para C30 - Fundacion Campbell',
    });
    expect(respuesta.empresa).toBe('C30 - Fundacion Campbell');
  });

  it('sin elegir, usa la empresa del ticket si el técnico la atiende', async () => {
    const { servicio, cambios } = armar(DOS_EMPRESAS);
    await servicio.asignar(ACTOR, 't1', 'u1');
    expect(cambios[0]).toMatchObject({ empresaAtencionCod: 'C31' });
  });

  it('rechaza una empresa que el técnico no atiende', async () => {
    const { servicio } = armar(DOS_EMPRESAS);
    await expect(servicio.asignar(ACTOR, 't1', 'u1', { servidor: 'CAMPBELL', cod: 'C99' })).rejects.toMatchObject({
      status: 400,
    });
  });

  it('pide elegir cuando tiene varias y ninguna es la del ticket', async () => {
    const { servicio } = armar({
      ...DOS_EMPRESAS,
      empresasAsignadas: [
        { servidor: 'CAMPBELL', empresaCod: 'C30' },
        { servidor: 'OTRO', empresaCod: 'X1' },
      ],
    });
    await expect(servicio.asignar(ACTOR, 't1', 'u1')).rejects.toMatchObject({ status: 400 });
  });

  it('un técnico sin empresas asignadas se asigna como siempre', async () => {
    const { servicio, avisos, cambios } = armar({
      niveles: [{ nivel: 'N1' }],
      servidoresAsignados: [],
      empresasAsignadas: [],
    });
    await servicio.asignar(ACTOR, 't1', 'u1');
    expect(cambios[0]).toMatchObject({ empresaAtencionCod: null });
    expect(avisos[0]!.titulo).toBe('MA-0030 te fue asignado');
  });

  it('el solicitante no recibe aviso al asignar y quien se asigna a sí mismo tampoco', async () => {
    const { servicio, avisos } = armar(DOS_EMPRESAS);
    await servicio.asignar(ACTOR, 't1', 'u1', { servidor: 'CAMPBELL', cod: 'C30' });
    expect(avisos.map((aviso) => aviso.usuarios)).toEqual([['u1']]);
    const { servicio: propio, avisos: avisosPropio } = armar(DOS_EMPRESAS);
    await propio.asignar({ id: 'u1', rol: 'TECNICO', sedeId: null, niveles: [] } as never, 't1', 'u1', {
      servidor: 'CAMPBELL',
      cod: 'C30',
    });
    expect(avisosPropio[0]?.usuarios ?? []).toEqual([]);
  });
});
