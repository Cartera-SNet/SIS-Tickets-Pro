import { registrar } from '../../common/log/registro';
import type { PrismaService } from '../../prisma/prisma.service';
import { empresaDe, type EmpresaCod } from './alcance-empresa';

export type AvisoCasosLiberados = (datos: {
  persona: string;
  numeros: string[];
  actorId: string;
  sedeId: string | null;
  /** Cada caso con su sede de Esculapio, para avisar solo a quien la maneja. */
  casos?: { numero: string; empresa: EmpresaCod | null }[];
}) => void;

/**
 * Los casos abiertos de quien ya no atiende vuelven a «sin asignar» y se avisa a los administradores
 * que los manejan (y, si la persona es de una empresa externa, a los de esa empresa).
 */
export async function liberarCasosDe(
  prisma: PrismaService,
  avisar: AvisoCasosLiberados | undefined,
  persona: { id: string; nombre: string; sedeId: string | null },
  actorId: string,
): Promise<void> {
  const abiertos = await prisma.ticket.findMany({
    where: {
      responsableId: persona.id,
      deletedAt: null,
      estado: { notIn: ['CERRADO', 'CERRADO_CON_ACTA', 'CERRADO_SIN_FIRMA', 'CANCELADO', 'DESCARTADO'] },
    },
    select: { id: true, numero: true, estado: true, empresaServidor: true, empresaCod: true },
  });
  if (abiertos.length === 0) return;
  for (const ticket of abiertos) {
    await prisma.ticket.update({
      where: { id: ticket.id },
      data: { responsableId: null, estado: ticket.estado === 'ASIGNADO' ? 'NUEVO' : ticket.estado },
    });
    await prisma.historial.create({
      data: {
        ticketId: ticket.id,
        usuarioId: actorId,
        tipo: 'liberacion',
        datosPrevios: { responsableId: persona.id, estado: ticket.estado },
        datosNuevos: { responsableId: null, motivo: 'La persona ya no atiende casos.' },
      },
    });
  }
  registrar('info', 'Casos liberados porque su responsable ya no atiende.', {
    evento: 'casos_liberados',
    persona: persona.id,
    cantidad: abiertos.length,
  });
  avisar?.({
    persona: persona.nombre,
    numeros: abiertos.map((fila) => fila.numero),
    actorId,
    sedeId: persona.sedeId,
    casos: abiertos.map((fila) => ({ numero: fila.numero, empresa: empresaDe(fila) })),
  });
}
