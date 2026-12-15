import { ConflictException, HttpException, HttpStatus, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { registrar } from '../../common/log/registro';
import { PrismaService } from '../../prisma/prisma.service';
import { esDominioPublico, normalizarDominio } from './dominios';

function malPedido(message: string): HttpException {
  return new HttpException({ code: 'validation_error', message }, HttpStatus.BAD_REQUEST);
}

/** Administración de los dominios que pueden ingresar con Google. */
@Injectable()
export class DominiosService {
  constructor(private readonly prisma: PrismaService) {}

  async listar() {
    const filas = await this.prisma.dominioPermitido.findMany({
      orderBy: { dominio: 'asc' },
      include: { sede: { select: { id: true, nombre: true, esExterna: true } } },
    });
    return filas.map((fila) => ({
      id: fila.id,
      dominio: fila.dominio,
      activo: fila.activo,
      sedeId: fila.sedeId,
      empresa: fila.sede?.nombre ?? null,
      externa: fila.sede?.esExterna ?? false,
    }));
  }

  async crear(entrada: { dominio: string; sedeId?: string | null }, actor: string) {
    const dominio = normalizarDominio(entrada.dominio);
    if (!dominio) throw malPedido('Escribe el dominio, por ejemplo empresa.com');
    if (esDominioPublico(dominio)) throw malPedido('Ese dominio es de correo público y no se puede permitir.');
    const sedeId = await this.sedeValida(entrada.sedeId ?? null);
    try {
      const fila = await this.prisma.dominioPermitido.create({ data: { dominio, sedeId } });
      registrar('info', 'Dominio agregado al ingreso con Google.', { evento: 'dominio_agregado', dominio, actor });
      return { id: fila.id };
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException({ code: 'conflict', message: 'Ese dominio ya está en la lista.' });
      }
      throw error;
    }
  }

  async editar(id: string, entrada: { sedeId?: string | null; activo?: boolean }, actor: string) {
    const actual = await this.prisma.dominioPermitido.findUnique({ where: { id } });
    if (!actual) throw new NotFoundException({ code: 'not_found', message: 'No se encontró el dominio.' });
    const datos: Prisma.DominioPermitidoUncheckedUpdateInput = {};
    if (entrada.sedeId !== undefined) datos.sedeId = await this.sedeValida(entrada.sedeId);
    if (entrada.activo !== undefined) datos.activo = entrada.activo;
    await this.prisma.dominioPermitido.update({ where: { id }, data: datos });
    registrar('info', 'Dominio del ingreso con Google cambiado.', {
      evento: 'dominio_cambiado',
      dominio: actual.dominio,
      activo: entrada.activo,
      actor,
    });
    return { ok: true };
  }

  async eliminar(id: string, actor: string) {
    const actual = await this.prisma.dominioPermitido.findUnique({ where: { id } });
    if (!actual) throw new NotFoundException({ code: 'not_found', message: 'No se encontró el dominio.' });
    await this.prisma.dominioPermitido.delete({ where: { id } });
    registrar('info', 'Dominio quitado del ingreso con Google.', {
      evento: 'dominio_quitado',
      dominio: actual.dominio,
      actor,
    });
    return { ok: true };
  }

  /** Sin empresa = la persona elige entre las del grupo. */
  private async sedeValida(sedeId: string | null): Promise<string | null> {
    if (!sedeId) return null;
    const sede = await this.prisma.sede.findFirst({
      where: { id: sedeId, deletedAt: null, activo: true },
      select: { id: true },
    });
    if (!sede) throw malPedido('Elige una empresa de la lista.');
    return sede.id;
  }
}
