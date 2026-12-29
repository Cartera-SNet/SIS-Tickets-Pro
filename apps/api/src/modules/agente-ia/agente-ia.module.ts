import { Body, Controller, Get, Module, Param, ParseUUIDPipe, Post, Req, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import { TicketsModule } from '../tickets/tickets.module';
import { AuthModule } from '../auth/auth.module';
import { CualquierPermiso, PermisoGuard } from '../auth/permiso.guard';
import { SesionGuard } from '../auth/sesion.guard';
import { PrismaService } from '../../prisma/prisma.service';
import type { Principal, RolAcceso } from '../auth/reglas-acceso';
import { AgenteService } from './agente.service';
import { dondeConversaciones } from './alcance-conversaciones';

function principalDe(peticion: Request): Principal {
  const usuario = peticion.usuario!;
  return {
    id: usuario.id,
    rol: usuario.rol as RolAcceso,
    sedeId: usuario.sedeId,
    niveles: usuario.niveles,
    externa: usuario.externa,
  };
}

@Controller('api/agente')
@UseGuards(SesionGuard, PermisoGuard)
export class AgenteSupervisionController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly agente: AgenteService,
  ) {}

  @Get('capacidades')
  @CualquierPermiso()
  capacidades() {
    return this.agente.capacidades();
  }

  @Post('web')
  @CualquierPermiso()
  async web(
    @Req() peticion: Request,
    @Body() cuerpo: { texto?: string; historial?: unknown; imagen?: unknown; crearCaso?: unknown },
  ) {
    const respuesta = await this.agente.conversarWeb(peticion.usuario!, {
      texto: typeof cuerpo?.texto === 'string' ? cuerpo.texto : '',
      historial: cuerpo?.historial,
      imagen: typeof cuerpo?.imagen === 'string' ? cuerpo.imagen : undefined,
      crearCaso: cuerpo?.crearCaso === true,
    });
    return { respuesta };
  }

  @Get('conversaciones')
  @CualquierPermiso()
  async listar(@Req() peticion: Request) {
    const filas = await this.prisma.conversacionIa.findMany({
      where: dondeConversaciones(principalDe(peticion)),
      orderBy: { fecha: 'desc' },
      take: 40,
      include: {
        usuario: { select: { nombre: true, celularVerificado: true } },
        articulo: { select: { codigo: true, titulo: true } },
        ticket: {
          select: {
            id: true,
            numero: true,
            categoria: { select: { nombre: true } },
            mensajes: {
              orderBy: { fecha: 'asc' },
              take: 30,
              select: { id: true, contenido: true, autorTipo: true, fecha: true, canal: true },
            },
          },
        },
      },
    });
    return filas.map((fila) => {
      const pasos = Array.isArray(fila.decisiones)
        ? (fila.decisiones as { tipo?: string }[]).map((paso) => paso.tipo).filter((tipo): tipo is string => Boolean(tipo))
        : [];
      return {
        id: fila.id,
        usuario: fila.usuario?.nombre ?? 'Sin usuario',
        confianza: fila.confianza,
        transferencia: fila.transferencia,
        articulo: fila.articulo?.titulo ?? null,
        articuloCodigo: fila.articulo?.codigo ?? null,
        ticket: fila.ticket?.numero ?? null,
        ticketId: fila.ticket?.id ?? null,
        celularVerificado: fila.usuario?.celularVerificado ?? false,
        categoria: fila.ticket?.categoria?.nombre ?? null,
        hilo: (fila.ticket?.mensajes ?? []).map((mensaje) => ({
          id: mensaje.id,
          lado: mensaje.autorTipo === 'USUARIO' ? 'usuario' : 'agente',
          texto: mensaje.contenido,
          fecha: mensaje.fecha,
        })),
        fecha: fila.fecha,
        pasos,
        decision: pasos[0] ?? '',
      };
    });
  }

  @Post('conversaciones/:id/tomar')
  @CualquierPermiso('tickets.ver_sede', 'tickets.asignar')
  async tomar(@Param('id', ParseUUIDPipe) id: string, @Req() peticion: Request) {
    const actual = await this.prisma.conversacionIa.findFirst({
      where: { AND: [{ id }, dondeConversaciones(principalDe(peticion))] },
    });
    if (!actual) {
      return { tomada: false };
    }
    const previas = Array.isArray(actual.decisiones) ? actual.decisiones : [];
    await this.prisma.conversacionIa.update({
      where: { id },
      data: {
        transferencia: false,
        decisiones: [...previas, { tipo: 'tomada', analistaId: peticion.usuario!.id }] as object,
      },
    });
    return { tomada: true };
  }
}

@Module({
  imports: [TicketsModule, AuthModule],
  controllers: [AgenteSupervisionController],
  providers: [AgenteService],
  exports: [AgenteService],
})
export class AgenteIaModule {}
