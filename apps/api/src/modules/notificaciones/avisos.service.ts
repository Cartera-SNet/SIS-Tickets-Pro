import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { ColaService } from '../cola/cola.service';
import { configCorreo } from '../cola/correo';
import { alcanceDeAdministrador, estaEnAlcance, type EmpresaCod } from '../auth/alcance-empresa';
import { enlacePorClave } from './enlace-aviso';
import { MATRIZ_DEFECTO, canalesPara, completarMatriz, matrizValida, type FilaMatriz } from './matriz';
import { TiempoRealGateway } from './tiempo-real.gateway';

const CLAVE_MATRIZ = 'matriz_notificaciones';

@Injectable()
export class AvisosService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cola: ColaService,
    private readonly tiempo: TiempoRealGateway,
  ) {}

  async leerMatriz(): Promise<FilaMatriz[]> {
    const fila = await this.prisma.configuracion.findUnique({ where: { clave: CLAVE_MATRIZ } });
    if (!fila) {
      return MATRIZ_DEFECTO;
    }
    try {
      const valor = JSON.parse(fila.valor) as unknown;
      return matrizValida(valor) ? completarMatriz(valor) : MATRIZ_DEFECTO;
    } catch {
      return MATRIZ_DEFECTO;
    }
  }

  /**
   * Ids de los administradores activos (para avisarles los movimientos importantes).
   * - los super administradores reciben todo;
   * - los del grupo, solo lo de las sedes de Esculapio que manejan (`empresa`);
   * - el de una empresa externa, solo lo de su empresa (`sedeId`).
   * Sin sede ni empresa es un aviso del sistema: solo llega a los super administradores.
   */
  async idsAdministradores(
    excluir: string[] = [],
    sedeId?: string | null,
    empresa?: EmpresaCod | null,
  ): Promise<string[]> {
    const filas = await this.prisma.usuario.findMany({
      where: {
        rol: 'ADMINISTRADOR',
        activo: true,
        deletedAt: null,
        id: { notIn: excluir },
        OR: [
          { superAdmin: true },
          ...(empresa ? [{ externa: false }] : []),
          ...(sedeId ? [{ externa: true, sedeId }] : []),
        ],
      },
      select: {
        id: true,
        rol: true,
        externa: true,
        superAdmin: true,
        servidoresAsignados: { select: { servidor: true } },
        empresasAsignadas: { select: { servidor: true, empresaCod: true } },
        empresasIngreso: { orderBy: { ultimo: 'desc' }, take: 1, select: { servidor: true, cod: true } },
      },
    });
    return filas
      .filter(
        (fila) =>
          fila.superAdmin ||
          fila.externa ||
          // Con un servidor completo asignado basta con que la sede sea de ese servidor.
          (empresa && estaEnAlcance(alcanceDeAdministrador(fila, fila.empresasIngreso?.[0], [empresa]), empresa)),
      )
      .map((fila) => fila.id);
  }

  /** Administradores de UNA empresa externa (los del grupo no se incluyen). */
  async idsAdministradoresDeEmpresa(sedeId: string, excluir: string[] = []): Promise<string[]> {
    const filas = await this.prisma.usuario.findMany({
      where: { rol: 'ADMINISTRADOR', activo: true, deletedAt: null, externa: true, sedeId, id: { notIn: excluir } },
      select: { id: true },
    });
    return filas.map((fila) => fila.id);
  }

  async guardarMatriz(filas: FilaMatriz[], usuarioId: string): Promise<FilaMatriz[]> {
    const previa = await this.leerMatriz();
    await this.prisma.configuracion.upsert({
      where: { clave: CLAVE_MATRIZ },
      update: { valor: JSON.stringify(filas), tipo: 'JSON' },
      create: {
        clave: CLAVE_MATRIZ,
        valor: JSON.stringify(filas),
        tipo: 'JSON',
        descripcion: 'Matriz de eventos y canales. Propuesta editable.',
      },
    });
    await this.prisma.historial.create({
      data: {
        usuarioId,
        tipo: 'matriz_notificaciones',
        datosPrevios: previa as unknown as Prisma.InputJsonValue,
        datosNuevos: filas as unknown as Prisma.InputJsonValue,
      },
    });
    return filas;
  }

  async avisar(entrada: {
    evento: string;
    usuarios: string[];
    titulo: string;
    cuerpo: string;
    clave?: (usuarioId: string) => string;
    ticketId?: string;
    enlace?: string;
    /** Prefijo para juntar avisos seguidos: si la persona aún no leyó uno con este prefijo, se actualiza ese en vez de crear otro. */
    agrupar?: { prefijo: string; titulo: string };
  }): Promise<void> {
    const matriz = await this.leerMatriz();
    const fila = matriz.find((item) => item.evento === entrada.evento);
    if (!fila || entrada.usuarios.length === 0) {
      return;
    }
    const personas = await this.prisma.usuario.findMany({
      where: { id: { in: entrada.usuarios }, activo: true, deletedAt: null },
      select: { id: true, celular: true, celularVerificado: true, correoNotificaciones: true, rol: true, externa: true },
    });
    for (const persona of personas) {
      const clave = entrada.clave?.(persona.id);
      const enlace =
        entrada.enlace ??
        enlacePorClave(clave ?? entrada.evento, persona, entrada.ticketId) ??
        (entrada.ticketId ? `/tickets/${entrada.ticketId}` : null);
      if (clave) {
        const existe = await this.prisma.notificacion.findFirst({ where: { usuarioId: persona.id, evento: clave } });
        if (existe) {
          continue;
        }
      }
      if (entrada.agrupar) {
        const pendiente = await this.prisma.notificacion.findFirst({
          where: {
            usuarioId: persona.id,
            evento: { startsWith: entrada.agrupar.prefijo },
            lecturas: { none: { usuarioId: persona.id } },
          },
          orderBy: { fecha: 'desc' },
          select: { id: true },
        });
        if (pendiente) {
          await this.prisma.notificacion.update({
            where: { id: pendiente.id },
            data: {
              titulo: entrada.agrupar.titulo,
              cuerpo: entrada.cuerpo,
              evento: clave ?? entrada.evento,
              enlace,
              fecha: new Date(),
            },
          });
          continue;
        }
      }
      const destino = canalesPara(fila, {
        celularVerificado: persona.celularVerificado,
        correo: persona.correoNotificaciones,
        conectado: this.tiempo.estaConectado(persona.id),
      });
      if (!destino.web && !destino.whatsapp && !destino.correo) {
        continue;
      }
      const aviso = await this.prisma.notificacion.create({
        data: {
          usuarioId: persona.id,
          evento: clave ?? entrada.evento,
          titulo: entrada.titulo,
          cuerpo: entrada.cuerpo,
          enlace,
        },
      });
      if (destino.web) {
        await this.prisma.notificacionEntrega.create({
          data: { notificacionId: aviso.id, canal: 'WEB', estado: 'PENDIENTE' },
        });
        this.tiempo.emitir(persona.id, 'notificacion', {
          id: aviso.id,
          evento: clave ?? entrada.evento,
          titulo: entrada.titulo,
          cuerpo: entrada.cuerpo,
          ticketId: entrada.ticketId,
          enlace,
        });
      }
      if (destino.whatsapp && persona.celular && entrada.evento !== 'whatsapp_fallo') {
        try {
          await this.cola.encolar('whatsapp', {
            destino: persona.celular,
            texto: `${entrada.titulo}. ${entrada.cuerpo}`,
          });
          await this.prisma.notificacionEntrega.create({
            data: { notificacionId: aviso.id, canal: 'WHATSAPP', estado: 'ENVIADO' },
          });
        } catch {
          await this.prisma.notificacionEntrega.create({
            data: { notificacionId: aviso.id, canal: 'WHATSAPP', estado: 'FALLIDO', detalle: 'cola' },
          });
          await this.compensarFallo(
            destino.correo ? null : persona.correoNotificaciones,
            entrada.titulo,
            entrada.cuerpo,
            aviso.id,
            enlace,
          );
        }
      }
      if (destino.correo && persona.correoNotificaciones) {
        await this.enviarCorreo(persona.correoNotificaciones, entrada.titulo, entrada.cuerpo, aviso.id, enlace);
      }
    }
  }

  private async compensarFallo(
    correo: string | null,
    titulo: string,
    cuerpo: string,
    avisoId: string,
    enlace: string | null,
  ): Promise<void> {
    if (correo) {
      await this.enviarCorreo(correo, titulo, cuerpo, avisoId, enlace);
    }
    // Es un problema del sistema, no de una empresa: solo lo reciben los administradores del grupo.
    await this.avisar({
      evento: 'whatsapp_fallo',
      usuarios: await this.idsAdministradores(),
      titulo: 'Falló un envío de WhatsApp',
      cuerpo: 'Se reintenta por correo y queda el aviso en la mesa.',
    });
  }

  /** La entrega queda pendiente hasta que la cola envía el correo de verdad. */
  private async enviarCorreo(
    destino: string,
    titulo: string,
    cuerpo: string,
    avisoId: string,
    enlace: string | null,
  ): Promise<void> {
    if (!configCorreo()) {
      await this.prisma.notificacionEntrega.create({
        data: { notificacionId: avisoId, canal: 'CORREO', estado: 'FALLIDO', detalle: 'El correo no está configurado.' },
      });
      return;
    }
    const entrega = await this.prisma.notificacionEntrega.create({
      data: { notificacionId: avisoId, canal: 'CORREO', estado: 'PENDIENTE' },
    });
    try {
      await this.cola.encolar('correo', {
        destino,
        asunto: titulo,
        texto: cuerpo,
        enlace,
        entregaId: entrega.id,
        evento: 'correo',
      });
    } catch {
      await this.prisma.notificacionEntrega.update({
        where: { id: entrega.id },
        data: { estado: 'FALLIDO', detalle: 'cola' },
      });
    }
  }
}
