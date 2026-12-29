import {
  Inject,
  Injectable,
  HttpException,
  HttpStatus,
  NotFoundException,
  Optional,
  type OnApplicationBootstrap,
} from '@nestjs/common';
import { ESCULAPIO } from '../../adapters/adaptadores.module';
import type { EmpresaEsculapio, EsculapioClient } from '../../adapters/contratos';
import { registrar } from '../../common/log/registro';
import type { Entorno } from '../../config/entorno';
import { ENTORNO } from '../../config/entorno.token';
import { PrismaService } from '../../prisma/prisma.service';
import { sedeDeEmpresa } from '../tickets/empresa-atencion';
import { estaEnAlcance, paraFiltro, type EmpresaCod } from './alcance-empresa';

function malPedido(message: string): HttpException {
  return new HttpException({ code: 'validation_error', message }, HttpStatus.BAD_REQUEST);
}

export type EmpresaElegida = { servidor: string; cod: string };

export type ResultadoCatalogo = { ok: boolean; empresas: number; omitido?: boolean; motivo?: string };

const QUINCE_MINUTOS = 15 * 60 * 1000;

/** Servidores y empresas de Esculapio a los que puede entrar cada persona (lo define el administrador). */
@Injectable()
export class AccesosEsculapioService implements OnApplicationBootstrap {
  private ultimaActualizacion = 0;
  /** Lo que pasó en la última consulta, para avisarle al administrador en pantalla. */
  private estadoCatalogo: { caidos: string[]; motivo: string | null } = { caidos: [], motivo: null };
  private enCurso: Promise<ResultadoCatalogo> | null = null;

  constructor(
    private readonly prisma: PrismaService,
    @Inject(ESCULAPIO) private readonly esculapio: EsculapioClient,
    @Optional() @Inject(ENTORNO) private readonly entorno?: Entorno,
  ) {}

  /** Al arrancar se arma la lista completa, sin esperar a que alguien ingrese (no frena el arranque). */
  onApplicationBootstrap(): void {
    void this.actualizarCatalogo(true).catch(() => undefined);
  }

  /**
   * Consulta TODOS los servidores con el usuario de catálogo (variables ESCULAPIO_CATALOGO_*) y guarda
   * sus empresas, así el administrador las ve completas aunque nadie haya ingresado con ellas.
   * Se repite como máximo cada 15 minutos, salvo que se fuerce.
   */
  actualizarCatalogo(forzar = false): Promise<ResultadoCatalogo> {
    if (this.enCurso) return this.enCurso;
    if (!forzar && Date.now() - this.ultimaActualizacion < QUINCE_MINUTOS) {
      return Promise.resolve({ ok: true, empresas: 0, omitido: true });
    }
    this.enCurso = this.consultarCatalogo().finally(() => {
      this.enCurso = null;
    });
    return this.enCurso;
  }

  private async consultarCatalogo(): Promise<ResultadoCatalogo> {
    const usuario = this.entorno?.esculapioCatalogoUsuario;
    const password = this.entorno?.esculapioCatalogoClave;
    if (!usuario || !password) {
      this.estadoCatalogo = { caidos: [], motivo: 'sin_usuario' };
      return { ok: false, empresas: 0, motivo: 'sin_usuario' };
    }
    const inicio = Date.now();
    let servidores;
    try {
      servidores = await this.esculapio.obtenerServidores();
    } catch (error) {
      registrar('warn', 'No se pudo armar la lista de servidores y empresas: Esculapio no entregó los servidores.', {
        evento: 'catalogo_esculapio_fallo',
        causa: error instanceof Error ? error.message : String(error),
      });
      this.estadoCatalogo = { caidos: [], motivo: 'sin_servidores' };
      return { ok: false, empresas: 0, motivo: 'sin_servidores' };
    }
    const respuestas = await Promise.all(
      servidores.map(async (servidor) => {
        const nombre = servidor.Descripcion?.trim() ?? '';
        try {
          const empresas = await this.esculapio.obtenerEmpresas({
            ipConexion: servidor.Ip_Conexion,
            usuario,
            password,
            puerto: Number(servidor.Puerto ?? 3306),
          });
          return { nombre, empresas, error: null as string | null };
        } catch (error) {
          return {
            nombre,
            empresas: [] as EmpresaEsculapio[],
            error: error instanceof Error ? error.message : String(error),
          };
        }
      }),
    );
    this.estadoCatalogo = {
      caidos: respuestas.filter((item) => item.error && item.nombre).map((item) => item.nombre),
      motivo: null,
    };
    for (const fila of respuestas.filter((item) => item.error)) {
      registrar('warn', 'Un servidor de Esculapio no respondió al armar la lista de empresas.', {
        evento: 'catalogo_esculapio_servidor_fallo',
        servidor: fila.nombre,
        causa: fila.error,
      });
    }
    const lista = respuestas.flatMap((fila) =>
      fila.nombre
        ? fila.empresas
            .filter((empresa) => empresa.cod?.trim())
            .map((empresa) => ({ ...empresa, servidor: fila.nombre }))
        : [],
    );
    if (lista.length === 0) {
      registrar(
        'warn',
        'La lista de empresas quedó vacía. Revisa ESCULAPIO_CATALOGO_USUARIO y ESCULAPIO_CATALOGO_CLAVE en Railway.',
        { evento: 'catalogo_esculapio_vacio', servidores: servidores.length },
      );
      this.estadoCatalogo = { ...this.estadoCatalogo, motivo: 'sin_empresas' };
      return { ok: false, empresas: 0, motivo: 'sin_empresas' };
    }
    await this.guardarEmpresas(lista);
    await this.asegurarSedes(lista);
    this.ultimaActualizacion = Date.now();
    registrar('info', 'Lista de servidores y empresas de Esculapio actualizada.', {
      evento: 'catalogo_esculapio_actualizado',
      servidores: respuestas.map((fila) => ({
        servidor: fila.nombre,
        empresas: fila.empresas.length,
        ok: !fila.error,
      })),
      empresas: lista.length,
      ms: Date.now() - inicio,
    });
    return { ok: true, empresas: lista.length };
  }

  private async guardarEmpresas(lista: { servidor: string; cod: string; nombre: string; sede: string }[]) {
    const ahora = new Date();
    await this.prisma.$transaction(
      lista.map((empresa) =>
        this.prisma.catalogoEmpresaEsculapio.upsert({
          where: { servidor_cod: { servidor: empresa.servidor, cod: empresa.cod } },
          // Si Esculapio no manda la sede, se conserva la de la lista oficial.
          update: {
            nombre: empresa.nombre?.trim() || empresa.cod,
            sede: empresa.sede?.trim() || undefined,
            vistoEn: ahora,
          },
          create: {
            servidor: empresa.servidor,
            cod: empresa.cod,
            nombre: empresa.nombre?.trim() || empresa.cod,
            sede: empresa.sede?.trim() || null,
          },
        }),
      ),
    );
  }

  /**
   * Cada empresa del catálogo existe como sede, para poder verla en el inicio aunque aún no tenga tickets, y queda
   * enlazada a ella por servidor y código. Si hay lista oficial, no se crean sedes para empresas que no están en ella.
   */
  private async asegurarSedes(lista: { servidor: string; cod: string; nombre: string; sede: string }[]) {
    try {
      const [sedes, catalogo] = await Promise.all([
        this.prisma.sede.findMany({
          where: { deletedAt: null, esExterna: false },
          orderBy: { createdAt: 'asc' },
          select: { id: true, nombre: true, codigoEsculapio: true, esExterna: true },
        }),
        this.prisma.catalogoEmpresaEsculapio.findMany({
          select: { servidor: true, cod: true, sedeId: true, oficial: true },
        }),
      ]);
      const hayLista = catalogo.some((fila) => fila.oficial);
      for (const empresa of lista) {
        const nombre = empresa.nombre?.trim() || empresa.sede?.trim() || empresa.cod;
        const fila = catalogo.find((item) => item.servidor === empresa.servidor && item.cod === empresa.cod);
        let sedeId = sedeDeEmpresa({ cod: empresa.cod, nombre, sedeId: fila?.sedeId }, sedes);
        try {
          if (!sedeId) {
            if (hayLista && !fila?.oficial) continue;
            const creada = await this.prisma.sede.create({
              data: { nombre, codigoEsculapio: empresa.cod, ubicaciones: { create: { nombre: 'General' } } },
              select: { id: true, nombre: true, codigoEsculapio: true, esExterna: true },
            });
            sedes.push(creada);
            sedeId = creada.id;
          }
          if (fila?.sedeId === sedeId) continue;
          await this.prisma.catalogoEmpresaEsculapio.update({
            where: { servidor_cod: { servidor: empresa.servidor, cod: empresa.cod } },
            data: { sedeId },
          });
        } catch (error) {
          this.avisarSede(error, empresa.cod);
        }
      }
    } catch (error) {
      this.avisarSede(error, null);
    }
  }

  private avisarSede(error: unknown, empresa: string | null) {
    registrar('warn', 'No se pudo crear la sede de una empresa del catálogo.', {
      evento: 'catalogo_esculapio_sede_fallo',
      empresa,
      causa: error instanceof Error ? error.message : String(error),
    });
  }

  /** Lo que el administrador puede elegir: servidores de Esculapio y las empresas vistas en cada uno. */
  async catalogo(): Promise<{
    servidores: string[];
    empresas: { servidor: string; cod: string; nombre: string; sede?: string | null }[];
    avisos: { servidoresCaidos: string[]; motivo: string | null };
  }> {
    await this.actualizarCatalogo().catch(() => undefined);
    const nombres = new Set<string>();
    try {
      for (const servidor of await this.esculapio.obtenerServidores()) {
        const nombre = servidor.Descripcion?.trim();
        if (nombre) nombres.add(nombre);
      }
    } catch {
      // Si Esculapio no responde, se usan los servidores ya conocidos.
    }
    const todas = await this.prisma.catalogoEmpresaEsculapio.findMany({
      orderBy: [{ servidor: 'asc' }, { nombre: 'asc' }],
      select: { servidor: true, cod: true, nombre: true, sede: true, oficial: true },
    });
    // Se ofrecen las de la lista oficial; una que ya esté asignada a alguien se conserva para poder quitarla.
    const enUso = todas.some((empresa) => empresa.oficial)
      ? await this.prisma.usuarioEmpresaEsculapio.findMany({
          distinct: ['servidor', 'empresaCod'],
          select: { servidor: true, empresaCod: true },
        })
      : null;
    const empresas = todas
      .filter(
        (empresa) =>
          !enUso ||
          empresa.oficial ||
          enUso.some((fila) => fila.servidor === empresa.servidor && fila.empresaCod === empresa.cod),
      )
      .map(({ oficial: _oficial, ...empresa }) => empresa);
    for (const empresa of empresas) nombres.add(empresa.servidor);
    const asignados = await this.prisma.usuarioServidor.findMany({
      distinct: ['servidor'],
      select: { servidor: true },
    });
    for (const fila of asignados) nombres.add(fila.servidor);
    return {
      servidores: [...nombres].sort((a, b) => a.localeCompare(b, 'es')),
      empresas,
      avisos: { servidoresCaidos: this.estadoCatalogo.caidos, motivo: this.estadoCatalogo.motivo },
    };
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

  /** Lo que un administrador puede asignar: solo las sedes que maneja. */
  async catalogoDe(alcance: EmpresaCod[]) {
    const empresas = await this.prisma.catalogoEmpresaEsculapio.findMany({
      where: { OR: paraFiltro(alcance) },
      orderBy: [{ servidor: 'asc' }, { nombre: 'asc' }],
      select: { servidor: true, cod: true, nombre: true, sede: true },
    });
    return {
      servidores: [...new Set(empresas.map((empresa) => empresa.servidor))],
      empresas,
      avisos: { servidoresCaidos: [] as string[], motivo: null },
    };
  }

  /**
   * Un administrador asigna solo entre sus sedes. Las que la persona tiene con otro administrador no se tocan: si aún
   * no tenía nada asignado, se conservan aquellas con las que ya ha entrado.
   */
  async guardarDeSusSedes(usuarioId: string, pedidas: unknown, alcance: EmpresaCod[], actor: string) {
    const elegidas = this.leerEmpresas(pedidas);
    if (elegidas.some((empresa) => !estaEnAlcance(alcance, empresa))) {
      throw malPedido('Solo puedes asignar tus empresas.');
    }
    const persona = await this.prisma.usuario.findFirst({
      where: { id: usuarioId, deletedAt: null },
      select: {
        externa: true,
        empresasAsignadas: { select: { servidor: true, empresaCod: true } },
        empresasIngreso: { select: { servidor: true, cod: true } },
      },
    });
    if (!persona) throw new NotFoundException({ code: 'not_found', message: 'No se encontró la persona.' });
    if (persona.externa) throw malPedido('Las personas de empresas externas no usan servidores de Esculapio.');
    const previas = persona.empresasAsignadas.length
      ? persona.empresasAsignadas.map((fila) => ({ servidor: fila.servidor, cod: fila.empresaCod }))
      : persona.empresasIngreso.map(({ servidor, cod }) => ({ servidor, cod }));
    const empresas = [...previas.filter((empresa) => !estaEnAlcance(alcance, empresa)), ...elegidas];
    // Vacío significa «todas»: un administrador de unas sedes no puede dar eso.
    if (empresas.length === 0) throw malPedido('Deja al menos una empresa.');
    await this.reemplazar(usuarioId, empresas);
    registrar('info', 'Accesos de Esculapio de una persona cambiados.', {
      evento: 'accesos_esculapio_cambiados',
      usuarioId,
      actor,
      empresas: empresas.length,
    });
  }

  /** Deja a la persona con exactamente estas empresas (y los servidores de ellas). */
  async reemplazar(usuarioId: string, empresas: EmpresaCod[]) {
    const servidores = [...new Set(empresas.map((empresa) => empresa.servidor))];
    await this.prisma.$transaction([
      this.prisma.usuarioServidor.deleteMany({ where: { usuarioId } }),
      this.prisma.usuarioEmpresaEsculapio.deleteMany({ where: { usuarioId } }),
      this.prisma.usuarioServidor.createMany({ data: servidores.map((servidor) => ({ usuarioId, servidor })) }),
      this.prisma.usuarioEmpresaEsculapio.createMany({
        data: empresas.map(({ servidor, cod }) => ({ usuarioId, servidor, empresaCod: cod })),
      }),
    ]);
  }

  private leerServidores(valor: unknown): string[] {
    if (!Array.isArray(valor) || valor.length > 50) throw malPedido('Elige los servidores de la lista.');
    const lista = valor.map((item) => (typeof item === 'string' ? item.trim() : ''));
    if (lista.some((item) => !item || item.length > 80)) throw malPedido('Elige los servidores de la lista.');
    return [...new Set(lista)];
  }

  leerEmpresas(valor: unknown): EmpresaElegida[] {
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
