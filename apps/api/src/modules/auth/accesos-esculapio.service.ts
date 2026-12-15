import { Inject, Injectable, HttpException, HttpStatus, NotFoundException } from '@nestjs/common';
import { ESCULAPIO } from '../../adapters/adaptadores.module';
import type { EsculapioClient } from '../../adapters/contratos';
import { registrar } from '../../common/log/registro';
import { PrismaService } from '../../prisma/prisma.service';

function malPedido(message: string): HttpException {
  return new HttpException({ code: 'validation_error', message }, HttpStatus.BAD_REQUEST);
}

export type EmpresaElegida = { servidor: string; cod: string };

/** Servidores y empresas de Esculapio a los que puede entrar cada persona (lo define el administrador). */
@Injectable()
export class AccesosEsculapioService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(ESCULAPIO) private readonly esculapio: EsculapioClient,
  ) {}

  /** Lo que el administrador puede elegir: servidores de Esculapio y las empresas vistas en cada uno. */
  async catalogo(): Promise<{ servidores: string[]; empresas: { servidor: string; cod: string; nombre: string }[] }> {
    const nombres = new Set<string>();
    try {
      for (const servidor of await this.esculapio.obtenerServidores()) {
        const nombre = servidor.Descripcion?.trim();
        if (nombre) nombres.add(nombre);
      }
    } catch {
      // Si Esculapio no responde, se usan los servidores ya conocidos.
    }
    const empresas = await this.prisma.catalogoEmpresaEsculapio.findMany({
      orderBy: [{ servidor: 'asc' }, { nombre: 'asc' }],
      select: { servidor: true, cod: true, nombre: true },
    });
    for (const empresa of empresas) nombres.add(empresa.servidor);
    const asignados = await this.prisma.usuarioServidor.findMany({
      distinct: ['servidor'],
      select: { servidor: true },
    });
    for (const fila of asignados) nombres.add(fila.servidor);
    return { servidores: [...nombres].sort((a, b) => a.localeCompare(b, 'es')), empresas };
  }

  async guardar(usuarioId: string, entrada: { servidores?: unknown; empresas?: unknown }, actor: string) {
    const persona = await this.prisma.usuario.findFirst({
      where: { id: usuarioId, deletedAt: null },
      select: {
        externa: true,
        servidoresAsignados: { select: { servidor: true } },
        empresasAsignadas: { select: { servidor: true, empresaCod: true } },
      },
    });
    if (!persona) throw new NotFoundException({ code: 'not_found', message: 'No se encontró la persona.' });
    if (persona.externa) throw malPedido('Las personas de empresas externas no usan servidores de Esculapio.');

    const nuevosServidores = entrada.servidores === undefined ? null : this.leerServidores(entrada.servidores);
    const nuevasEmpresas = entrada.empresas === undefined ? null : this.leerEmpresas(entrada.empresas);
    const servidores = nuevosServidores ?? persona.servidoresAsignados.map((fila) => fila.servidor);
    const empresas = (
      nuevasEmpresas ?? persona.empresasAsignadas.map((fila) => ({ servidor: fila.servidor, cod: fila.empresaCod }))
    ).filter((empresa) => servidores.includes(empresa.servidor));

    if (nuevasEmpresas && nuevasEmpresas.some((empresa) => !servidores.includes(empresa.servidor))) {
      throw malPedido('Elige primero el servidor de esa empresa.');
    }
    const conocido = await this.catalogo();
    if (servidores.length > 0 && conocido.servidores.length === 0) {
      throw malPedido('No se pudo consultar los servidores. Intenta de nuevo.');
    }
    if (servidores.some((servidor) => !conocido.servidores.includes(servidor))) {
      throw malPedido('Ese servidor no existe.');
    }
    if (
      empresas.some(
        (empresa) => !conocido.empresas.some((fila) => fila.servidor === empresa.servidor && fila.cod === empresa.cod),
      )
    ) {
      throw malPedido('Esa empresa no está en la lista.');
    }

    const pasos = [];
    if (nuevosServidores) {
      pasos.push(this.prisma.usuarioServidor.deleteMany({ where: { usuarioId } }));
      if (servidores.length > 0) {
        pasos.push(
          this.prisma.usuarioServidor.createMany({ data: servidores.map((servidor) => ({ usuarioId, servidor })) }),
        );
      }
    }
    if (nuevasEmpresas || nuevosServidores) {
      pasos.push(this.prisma.usuarioEmpresaEsculapio.deleteMany({ where: { usuarioId } }));
      if (empresas.length > 0) {
        pasos.push(
          this.prisma.usuarioEmpresaEsculapio.createMany({
            data: empresas.map((empresa) => ({ usuarioId, servidor: empresa.servidor, empresaCod: empresa.cod })),
          }),
        );
      }
    }
    if (pasos.length > 0) await this.prisma.$transaction(pasos);
    registrar('info', 'Accesos de Esculapio de una persona cambiados.', {
      evento: 'accesos_esculapio_cambiados',
      usuarioId,
      actor,
      servidores: servidores.length,
      empresas: empresas.length,
    });
  }

  private leerServidores(valor: unknown): string[] {
    if (!Array.isArray(valor) || valor.length > 50) throw malPedido('Elige los servidores de la lista.');
    const lista = valor.map((item) => (typeof item === 'string' ? item.trim() : ''));
    if (lista.some((item) => !item || item.length > 80)) throw malPedido('Elige los servidores de la lista.');
    return [...new Set(lista)];
  }

  private leerEmpresas(valor: unknown): EmpresaElegida[] {
    if (!Array.isArray(valor) || valor.length > 500) throw malPedido('Elige las empresas de la lista.');
    const vistas = new Set<string>();
    const lista: EmpresaElegida[] = [];
    for (const item of valor) {
      const servidor = typeof item?.servidor === 'string' ? item.servidor.trim() : '';
      const cod = typeof item?.cod === 'string' ? item.cod.trim() : '';
      if (!servidor || !cod || servidor.length > 80 || cod.length > 80)
        throw malPedido('Elige las empresas de la lista.');
      const llave = `${servidor}|${cod}`;
      if (vistas.has(llave)) continue;
      vistas.add(llave);
      lista.push({ servidor, cod });
    }
    return lista;
  }
}
