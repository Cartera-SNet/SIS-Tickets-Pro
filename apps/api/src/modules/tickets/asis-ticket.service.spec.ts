import type { LlmProvider, MensajeLlm } from '../../adapters/contratos';
import { AsisTicketService } from './asis-ticket.service';

const ticketBase = {
  id: 't1',
  numero: 'MA-0030',
  titulo: 'NO ABRE LA PAGINA',
  descripcion: 'No me abre la página del correo',
  estado: 'NUEVO',
  asisEstado: 'ATENDIENDO' as string | null,
  responsableId: null,
  solicitanteId: 'u1',
  solicitante: { nombre: 'Ana Pérez' },
  impactoPuedeTrabajar: true,
  impactoPersonas: 1,
  prioridad: { codigo: 'BAJA' },
};

function montar(
  opciones: {
    modo?: 'mock' | 'real';
    respuesta?: string;
    falla?: boolean;
    ticket?: Partial<typeof ticketBase>;
    mensajes?: unknown[];
    /** Mensajes de ASIS que el ticket ya tiene (si es 0, el siguiente lleva el saludo). */
    previosAsis?: number;
  } = {},
) {
  const ticket = { ...ticketBase, ...opciones.ticket };
  const enviados: MensajeLlm[][] = [];
  const llm: LlmProvider = {
    modo: opciones.modo ?? 'real',
    chat: async (mensajes) => {
      enviados.push(mensajes);
      if (opciones.falla) throw new Error('El modelo respondió 401');
      return { content: opciones.respuesta ?? 'DECISION: TECNICO', toolCalls: [] };
    },
  };
  const mensajesCreados: { contenido: string; autorTipo: string }[] = [];
  const prisma = {
    ticket: {
      findFirst: jest.fn(async () => ticket),
      update: jest.fn(async () => ticket),
      updateMany: jest.fn(async () => ({ count: 1 })),
    },
    usuario: { findUnique: jest.fn(async () => ({ nombres: 'Ana', nombre: 'Ana Pérez' })) },
    mensaje: {
      count: jest.fn(async () => opciones.previosAsis ?? 0),
      findMany: jest.fn(
        async () => opciones.mensajes ?? [{ autorTipo: 'USUARIO', contenido: ticket.descripcion, adjunto: null }],
      ),
      create: jest.fn(async ({ data }: { data: { contenido: string; autorTipo: string } }) => {
        mensajesCreados.push(data);
        return { id: `m${mensajesCreados.length}`, canal: 'WEB', fecha: new Date() };
      }),
    },
    configuracion: { findMany: async () => [] },
    conversacionIa: { count: async () => 0, create: jest.fn() },
    baseConocimiento: { findFirst: jest.fn(async () => null), update: jest.fn() },
    historial: { create: jest.fn(async () => ({})) },
    adjunto: { findUnique: jest.fn(async () => null) },
  };
  const avisados: { evento: string; usuarios: string[]; titulo: string }[] = [];
  const avisos = {
    avisar: jest.fn(async (entrada: { evento: string; usuarios: string[]; titulo: string }) => {
      avisados.push(entrada);
    }),
    idsAdministradores: jest.fn(async () => ['a1', 'a2']),
  };
  const tiempo = { emitir: jest.fn(), emitirTicket: jest.fn() };
  const servicio = new AsisTicketService(prisma as never, avisos as never, tiempo as never, llm);
  return { servicio, prisma, enviados, mensajesCreados, avisados, avisos, tiempo };
}

const esperar = () => new Promise((resolver) => setImmediate(resolver));

describe('ASIS atiende un ticket', () => {
  it('ayuda con pasos sencillos y deja el caso con ASIS', async () => {
    const { servicio, mensajesCreados, prisma } = montar({
      respuesta: 'DECISION: AYUDAR\n1. Recarga la página.\n¿Te funcionó? Si no, toca «Pedir un técnico».',
    });
    await servicio.iniciar('u1', 't1');
    await esperar();
    await esperar();
    expect(mensajesCreados).toHaveLength(1);
    expect(mensajesCreados[0]).toMatchObject({ autorTipo: 'AGENTE_IA' });
    expect(mensajesCreados[0]!.contenido).toContain('Recarga la página');
    expect(prisma.ticket.update).not.toHaveBeenCalled();
  });

  it('lee el caso una sola vez aunque la pantalla lo pida dos veces', async () => {
    const { servicio, prisma } = montar({ respuesta: 'DECISION: TECNICO' });
    prisma.ticket.updateMany.mockResolvedValueOnce({ count: 1 }).mockResolvedValueOnce({ count: 0 });
    expect(await servicio.iniciar('u1', 't1')).toEqual({ iniciado: true });
    expect(await servicio.iniciar('u1', 't1')).toEqual({ iniciado: false });
  });

  it('si es difícil, avisa que ya fue enviado a un técnico y avisa a los administradores', async () => {
    const { servicio, mensajesCreados, avisados, prisma } = montar({ respuesta: 'DECISION: TECNICO' });
    await servicio.iniciar('u1', 't1');
    await esperar();
    await esperar();
    expect(prisma.ticket.updateMany).toHaveBeenCalledWith({
      where: { id: 't1', asisEstado: 'ATENDIENDO', responsableId: null, deletedAt: null },
      data: { asisEstado: 'DERIVADO' },
    });
    expect(mensajesCreados[0]!.contenido).toContain('ya fue enviada a un técnico');
    const aviso = avisados.find((a) => a.evento === 'tecnico_solicitado');
    expect(aviso?.usuarios).toEqual(['a1', 'a2']);
  });

  it('con modelo, un mantenimiento se lee antes de decidir', async () => {
    const { servicio, enviados } = montar({
      ticket: { titulo: 'SOLICITUD DE MANTENIMIENTO PREVENTIVO' },
      respuesta: 'DECISION: TECNICO',
    });
    await servicio.iniciar('u1', 't1');
    await esperar();
    await esperar();
    expect(enviados).toHaveLength(1);
    expect(JSON.stringify(enviados[0])).toContain('No preguntes cómo le afecta');
    expect(JSON.stringify(enviados[0])).toContain('puede seguir trabajando');
    expect(JSON.stringify(enviados[0])).toContain('Prioridad ya calculada: BAJA');
  });

  it('sin modelo, un mantenimiento va directo a técnico', async () => {
    const { servicio, enviados, prisma } = montar({
      modo: 'mock',
      ticket: { titulo: 'SOLICITUD DE MANTENIMIENTO PREVENTIVO' },
    });
    await servicio.iniciar('u1', 't1');
    await esperar();
    await esperar();
    expect(enviados).toHaveLength(0);
    expect(prisma.ticket.updateMany).toHaveBeenCalledWith({
      where: { id: 't1', asisEstado: 'ATENDIENDO', responsableId: null, deletedAt: null },
      data: { asisEstado: 'DERIVADO' },
    });
  });

  it('si el modelo falla, el caso va a un técnico y la persona lo sabe', async () => {
    const { servicio, mensajesCreados, prisma } = montar({ falla: true });
    await servicio.iniciar('u1', 't1');
    await esperar();
    await esperar();
    expect(prisma.ticket.updateMany).toHaveBeenCalledWith({
      where: { id: 't1', asisEstado: 'ATENDIENDO', responsableId: null, deletedAt: null },
      data: { asisEstado: 'DERIVADO' },
    });
    expect(mensajesCreados[0]!.contenido).toContain('No pude revisar tu caso');
  });

  it('sin modelo conectado y sin artículo, el caso va a un técnico', async () => {
    const { servicio, prisma, enviados } = montar({ modo: 'mock' });
    await servicio.iniciar('u1', 't1');
    await esperar();
    await esperar();
    expect(enviados).toHaveLength(0);
    expect(prisma.ticket.updateMany).toHaveBeenCalledWith({
      where: { id: 't1', asisEstado: 'ATENDIENDO', responsableId: null, deletedAt: null },
      data: { asisEstado: 'DERIVADO' },
    });
  });

  it('no manda contraseñas al modelo: pide quitarlas', async () => {
    const { servicio, enviados, mensajesCreados } = montar({
      ticket: { descripcion: 'mi contraseña es abc123 y no entra' },
    });
    await servicio.iniciar('u1', 't1');
    await esperar();
    await esperar();
    expect(enviados).toHaveLength(0);
    expect(mensajesCreados[0]!.contenido).toContain('no escribas contraseñas');
  });

  it('no le cuenta a la persona pasos técnicos que sugiera el modelo', async () => {
    const { servicio, prisma } = montar({ respuesta: 'DECISION: AYUDAR\n1. Abre cmd y escribe ping.' });
    await servicio.iniciar('u1', 't1');
    await esperar();
    await esperar();
    expect(prisma.ticket.updateMany).toHaveBeenCalledWith({
      where: { id: 't1', asisEstado: 'ATENDIENDO', responsableId: null, deletedAt: null },
      data: { asisEstado: 'DERIVADO' },
    });
  });

  it('el modelo siempre recibe turnos que empiezan y terminan con la persona', async () => {
    const { servicio, enviados } = montar({
      respuesta: 'DECISION: TECNICO',
      mensajes: [
        { autorTipo: 'AGENTE_IA', contenido: 'Hola', adjunto: null },
        { autorTipo: 'USUARIO', contenido: 'Sigue igual', adjunto: null },
        { autorTipo: 'AGENTE_IA', contenido: 'Prueba esto', adjunto: null },
      ],
    });
    servicio.responder('t1');
    await esperar();
    await esperar();
    const turnos = enviados[0]!.filter((m) => m.role !== 'system');
    expect(turnos[0]!.role).toBe('user');
    expect(turnos.at(-1)!.role).toBe('user');
  });
});

describe('pedir técnico y «ya quedó»', () => {
  it('pedir técnico avisa a los administradores y deja constancia en el chat', async () => {
    const { servicio, mensajesCreados, avisados, prisma } = montar({ previosAsis: 2 });
    const resultado = await servicio.pedirTecnico('u1', 't1');
    expect(resultado.estado).toBe('TECNICO_SOLICITADO');
    expect(prisma.ticket.update).toHaveBeenCalledWith({
      where: { id: 't1' },
      data: { asisEstado: 'TECNICO_SOLICITADO' },
    });
    expect(mensajesCreados[0]!.contenido).toContain('pedí un técnico');
    expect(avisados.find((a) => a.evento === 'tecnico_solicitado')?.titulo).toContain('Ana Pérez pide un técnico');
  });

  it('pedir técnico antes de la 2.ª respuesta de ASIS se rechaza y no cambia nada', async () => {
    const { servicio, avisos, prisma } = montar({ previosAsis: 1 });
    await expect(servicio.pedirTecnico('u1', 't1')).rejects.toMatchObject({ status: 409 });
    expect(prisma.ticket.update).not.toHaveBeenCalled();
    expect(avisos.avisar).not.toHaveBeenCalled();
  });

  it('pedir técnico dos veces no repite el aviso', async () => {
    const { servicio, avisos } = montar({ ticket: { asisEstado: 'TECNICO_SOLICITADO' } });
    await servicio.pedirTecnico('u1', 't1');
    expect(avisos.avisar).not.toHaveBeenCalled();
  });

  it('solo el dueño del ticket puede pedir técnico', async () => {
    const { servicio } = montar();
    await expect(servicio.pedirTecnico('otro', 't1')).rejects.toMatchObject({ status: 404 });
  });

  it('«ya quedó» cierra el caso resuelto por ASIS', async () => {
    const { servicio, prisma, mensajesCreados, avisos } = montar();
    await servicio.resuelto('u1', 't1');
    const datos = (
      prisma.ticket.update.mock.calls[0] as unknown as [{ data: { estado: string; asisEstado: string } }]
    )[0].data;
    expect(datos).toMatchObject({ estado: 'CERRADO', asisEstado: 'RESUELTO' });
    expect(mensajesCreados[0]!.contenido).toContain('Cerré tu caso');
    expect(avisos.avisar).not.toHaveBeenCalledWith(expect.objectContaining({ evento: 'tecnico_solicitado' }));
  });

  it('si ya había pedido técnico, avisa a los administradores que ya no hace falta', async () => {
    const { servicio, avisados } = montar({ ticket: { asisEstado: 'TECNICO_SOLICITADO' } });
    await servicio.resuelto('u1', 't1');
    expect(avisados.find((a) => a.evento === 'tecnico_solicitado')?.titulo).toContain('ya quedó resuelto');
  });

  it('no cierra un caso que ya tiene técnico', async () => {
    const { servicio } = montar({ ticket: { asisEstado: null, responsableId: 'x' as never } });
    await expect(servicio.resuelto('u1', 't1')).rejects.toMatchObject({ status: 409 });
  });
});

describe('esperas de ASIS', () => {
  const ahora = new Date('2026-12-29T15:00:00Z');
  const hace = (minutos: number) => new Date(ahora.getTime() - minutos * 60_000);

  function conCaso(autorTipo: string, minutos: number) {
    const armado = montar();
    (armado.prisma.ticket as Record<string, unknown>).findMany = jest.fn(async () => [
      { ...ticketBase, sedeId: null, fechaCreacion: hace(600), mensajes: [{ autorTipo, fecha: hace(minutos) }] },
    ]);
    return armado;
  }

  it('si ASIS no responde en 10 minutos, el caso pasa a un técnico', async () => {
    const { servicio, mensajesCreados } = conCaso('USUARIO', 11);
    expect(await servicio.vencerEsperas(ahora)).toBe(1);
    expect(mensajesCreados[0]!.contenido).toContain('No pude revisar tu caso');
  });

  it('a la persona se le esperan dos horas', async () => {
    expect(await conCaso('AGENTE_IA', 60).servicio.vencerEsperas(ahora)).toBe(0);
    const { servicio, mensajesCreados } = conCaso('AGENTE_IA', 121);
    expect(await servicio.vencerEsperas(ahora)).toBe(1);
    expect(mensajesCreados[0]!.contenido).toContain('no recibí respuesta');
  });

  it('no deriva un caso que ya fue asignado', async () => {
    const { servicio, prisma, mensajesCreados } = conCaso('USUARIO', 30);
    prisma.ticket.updateMany.mockResolvedValueOnce({ count: 0 });
    expect(await servicio.vencerEsperas(ahora)).toBe(0);
    expect(mensajesCreados).toHaveLength(0);
  });
});

describe('ASIS se presenta', () => {
  it('el primer mensaje empieza con el saludo, incluso cuando el caso va directo a un técnico', async () => {
    const { servicio, mensajesCreados } = montar({
      modo: 'mock',
      ticket: { descripcion: 'Necesito mantenimiento del equipo' },
    });
    await servicio.iniciar('u1', 't1');
    await esperar();
    await esperar();
    expect(mensajesCreados[0]?.contenido.startsWith('Hola Ana, soy ASIS, el asistente de TI')).toBe(true);
    expect(mensajesCreados[0]?.contenido).toContain('ya fue enviada a un técnico');
  });

  it('los mensajes siguientes no repiten el saludo', async () => {
    const { servicio, mensajesCreados } = montar({
      previosAsis: 1,
      respuesta: 'DECISION: AYUDAR\n1. Recarga la página.\n¿Te funcionó?',
    });
    await servicio.responder('t1');
    await esperar();
    await esperar();
    expect(mensajesCreados[0]?.contenido.startsWith('Hola')).toBe(false);
  });
});
