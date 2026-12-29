import { Controller, Get, Param, ParseUUIDPipe, Post, Req, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import { PrismaService } from '../../prisma/prisma.service';
import { CualquierPermiso, PermisoGuard } from '../auth/permiso.guard';
import { SesionGuard } from '../auth/sesion.guard';
import { enlacePorClave, idDeActa, type PersonaAviso } from './enlace-aviso';

@Controller('api/notificaciones')
@UseGuards(SesionGuard, PermisoGuard)
export class NotificacionesController {
  constructor(private readonly prisma: PrismaService) {}

  /** Los avisos anteriores a guardar el enlace lo calculan al leerse. */
  private async conEnlace<T extends { evento: string; enlace?: string | null }>(filas: T[], persona: PersonaAviso) {
    const actas = filas.filter((fila) => !fila.enlace).map((fila) => idDeActa(fila.evento)).filter((id): id is string => Boolean(id));
    const tickets = new Map<string, string | null>();
    if (actas.length > 0 && persona.rol === 'SOLICITANTE') {
      const encontradas = await this.prisma.acta.findMany({ where: { id: { in: actas } }, select: { id: true, ticketId: true } });
      for (const acta of encontradas) tickets.set(acta.id, acta.ticketId);
    }
    return filas.map((fila) => ({
      ...fila,
      enlace: fila.enlace || enlacePorClave(fila.evento, persona, tickets.get(idDeActa(fila.evento) ?? '')),
    }));
  }

  @Get()
  async listar(@Req() peticion: Request) {
    const filas = await this.prisma.notificacion.findMany({
      where: { usuarioId: peticion.usuario!.id },
      orderBy: { fecha: 'desc' },
      take: 30,
      select: {
        id: true,
        titulo: true,
        cuerpo: true,
        fecha: true,
        evento: true,
        enlace: true,
        entregas: { select: { canal: true, estado: true } },
      },
    });
    return this.conEnlace(filas, peticion.usuario!);
  }

  /** Avisos sin leer de la persona: la pantalla los usa para el contador de la campana y para no perder ninguno. */
  @Get('sin-leer')
  async sinLeer(@Req() peticion: Request) {
    const usuarioId = peticion.usuario!.id;
    const donde = { usuarioId, lecturas: { none: { usuarioId } } };
    const [total, items] = await Promise.all([
      this.prisma.notificacion.count({ where: donde }),
      this.prisma.notificacion.findMany({
        where: donde,
        orderBy: { fecha: 'desc' },
        take: 20,
        select: { id: true, titulo: true, cuerpo: true, fecha: true, evento: true, enlace: true },
      }),
    ]);
    return { total, items: await this.conEnlace(items, peticion.usuario!) };
  }

  /** Marca como leídas todas las notificaciones sin leer de la persona. */
  @Post('leidas-todas')
  @CualquierPermiso('tickets.ver_propios', 'tickets.ver_sede')
  async leidasTodas(@Req() peticion: Request) {
    const usuarioId = peticion.usuario!.id;
    const pendientes = await this.prisma.notificacion.findMany({
      where: { usuarioId, lecturas: { none: { usuarioId } } },
      select: { id: true },
    });
    if (pendientes.length === 0) {
      return { marcadas: 0 };
    }
    const ids = pendientes.map((fila) => fila.id);
    await this.prisma.lecturaNotificacion.createMany({
      data: ids.map((notificacionId) => ({ notificacionId, usuarioId })),
      skipDuplicates: true,
    });
    await this.prisma.notificacionEntrega.updateMany({
      where: { notificacionId: { in: ids }, canal: 'WEB' },
      data: { estado: 'LEIDO' },
    });
    return { marcadas: ids.length };
  }

  @Post(':id/leida')
  @CualquierPermiso('tickets.ver_propios', 'tickets.ver_sede')
  async leida(@Req() peticion: Request, @Param('id', ParseUUIDPipe) id: string) {
    const propia = await this.prisma.notificacion.findFirst({
      where: { id, usuarioId: peticion.usuario!.id },
    });
    if (!propia) {
      return { leida: false };
    }
    await this.prisma.lecturaNotificacion.upsert({
      where: { notificacionId_usuarioId: { notificacionId: id, usuarioId: peticion.usuario!.id } },
      update: {},
      create: { notificacionId: id, usuarioId: peticion.usuario!.id },
    });
    const previa = await this.prisma.notificacionEntrega.findFirst({ where: { notificacionId: id, canal: 'WEB' } });
    if (previa) {
      await this.prisma.notificacionEntrega.update({ where: { id: previa.id }, data: { estado: 'LEIDO' } });
    } else {
      await this.prisma.notificacionEntrega.create({ data: { notificacionId: id, canal: 'WEB', estado: 'LEIDO' } });
    }
    return { leida: true };
  }
}
