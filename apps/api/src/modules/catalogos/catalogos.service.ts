import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { empresasDeAtencion, sedeDeEmpresa } from '../tickets/empresa-atencion';
import { estaEnAlcance, paraFiltro, type Ambito, type EmpresaCod } from '../auth/alcance-empresa';
import { deArea, deEquipo, deSede } from '../auth/ambito';
import { PrismaService } from '../../prisma/prisma.service';
import { normalizarNombre } from '../actas/logo-empresa';

const SEDES_SIMULADAS = [
  {
    codigo: '02',
    nombre: 'Sede Sur',
    ubicaciones: [{ nombre: 'Recepción', piso: '1', puesto: '1' }],
  },
  {
    codigo: '99',
    nombre: 'Sede Norte',
    ubicaciones: [] as { nombre: string; piso: string; puesto: string }[],
  },
];

@Injectable()
export class CatalogosService {
  constructor(private readonly prisma: PrismaService) {}

  categorias() {
    return this.prisma.categoria.findMany({
      where: { deletedAt: null, activo: true },
      orderBy: { nombre: 'asc' },
      include: { subcategorias: { where: { deletedAt: null, activo: true }, orderBy: { nombre: 'asc' } } },
    });
  }

  async crearCategoria(nombre: string) {
    return this.prisma.categoria.create({ data: { nombre: nombre.trim() } });
  }

  async desactivarCategoria(id: string) {
    return this.prisma.categoria.update({ where: { id }, data: { activo: false, deletedAt: new Date() } });
  }

  async crearSubcategoria(categoriaId: string, nombre: string) {
    return this.prisma.subcategoria.create({ data: { categoriaId, nombre: nombre.trim() } });
  }

  sedes(ambito?: Ambito) {
    return this.prisma.sede.findMany({
      where: { deletedAt: null, activo: true, ...deSede(ambito) },
      orderBy: { nombre: 'asc' },
      include: { ubicaciones: { where: { deletedAt: null, activo: true } } },
    });
  }

  /**
   * Empresas entre las que la persona puede cambiar la vista («empresa activa»):
   * - administrador del grupo: todas;
   * - técnico: las de sus empresas asignadas (o las de sus servidores) y, si no tiene nada marcado, las de sus tickets;
   * - los demás: ninguna (ven una sola empresa fija).
   */
  async empresasActivas(principal: { id: string; rol: string; externa?: boolean; alcance?: EmpresaCod[] | null }) {
    const elegir = { id: true, nombre: true, codigo: true, codigoEsculapio: true } as const;
    const comoSede = (sede: { id: string; nombre: string; codigo: string | null; codigoEsculapio: string | null }) => ({
      ...sede,
      sedeId: sede.id,
      cod: null,
      servidor: null,
    });
    if (principal.rol === 'ADMINISTRADOR' && !principal.externa) {
      const sedes = await this.prisma.sede.findMany({
        where: { deletedAt: null, activo: true, ...deSede(principal.alcance ? { empresas: principal.alcance } : undefined) },
        orderBy: { nombre: 'asc' },
        select: elegir,
      });
      return sedes.map(comoSede);
    }
    if (principal.rol !== 'TECNICO' || principal.externa) return [];
    const persona = await this.prisma.usuario.findFirst({
      where: { id: principal.id },
      select: {
        servidoresAsignados: { select: { servidor: true } },
        empresasAsignadas: { select: { servidor: true, empresaCod: true } },
      },
    });
    const catalogo =
      persona?.servidoresAsignados.length || persona?.empresasAsignadas.length
        ? await this.prisma.catalogoEmpresaEsculapio.findMany({
            select: { servidor: true, cod: true, nombre: true, sedeId: true },
          })
        : [];
    const asignadas = empresasDeAtencion(persona ?? {}, catalogo);
    if (asignadas.length > 0) {
      // Cada empresa de Esculapio (C30, CCSO…) es una opción propia, aunque varias caigan en la misma sede.
      const sedes = await this.prisma.sede.findMany({
        where: { deletedAt: null, activo: true },
        orderBy: { nombre: 'asc' },
        select: elegir,
      });
      const opciones: ReturnType<typeof comoEmpresa>[] = [];
      for (const empresa of asignadas) {
        const enlazada = catalogo.find((fila) => fila.servidor === empresa.servidor && fila.cod === empresa.cod);
        const sedeId = sedeDeEmpresa({ ...empresa, sedeId: enlazada?.sedeId }, sedes);
        if (!sedeId || opciones.some((fila) => fila.id === `${empresa.servidor}|${empresa.cod}`)) continue;
        opciones.push(comoEmpresa(empresa, sedeId));
      }
      return opciones.sort((a, b) => a.nombre.localeCompare(b.nombre) || a.cod.localeCompare(b.cod));
    }
    const sedes = await this.prisma.sede.findMany({
      where: {
        deletedAt: null,
        activo: true,
        tickets: { some: { deletedAt: null, OR: [{ responsableId: principal.id }, { solicitanteId: principal.id }] } },
      },
      orderBy: { nombre: 'asc' },
      select: elegir,
    });
    return sedes.map(comoSede);
  }

  async crearSede(nombre: string, codigo?: string) {
    return this.prisma.sede.create({ data: { nombre: nombre.trim(), codigo: codigo?.trim() || null } });
  }

  /**
   * Guarda el logo de la empresa/sede para el PDF del acta y actualiza el índice de logos.
   */
  async guardarLogoSede(
    sedeId: string,
    archivo: { originalname: string; buffer: Buffer; mimetype: string; size: number },
  ) {
    const sede = await this.prisma.sede.findFirst({ where: { id: sedeId, deletedAt: null, activo: true } });
    if (!sede) {
      throw new HttpException({ code: 'not_found', message: 'No se encontró la sede.' }, HttpStatus.NOT_FOUND);
    }
    const mime = (archivo.mimetype || '').toLowerCase();
    if (!['image/png', 'image/jpeg', 'image/jpg', 'image/webp'].includes(mime)) {
      throw new HttpException(
        { code: 'validation_error', message: 'El logo debe ser PNG, JPG o WEBP.' },
        HttpStatus.BAD_REQUEST,
      );
    }
    if (archivo.size > 2 * 1024 * 1024) {
      throw new HttpException(
        { code: 'validation_error', message: 'El logo no puede superar 2 MB.' },
        HttpStatus.BAD_REQUEST,
      );
    }
    const ext = mime.includes('jpeg') || mime.includes('jpg') ? 'jpg' : mime.includes('webp') ? 'webp' : 'png';
    const nombreArchivo = `sede-${sede.id}.${ext}`;
    for (const carpeta of carpetasLogos()) {
      mkdirSync(carpeta, { recursive: true });
      writeFileSync(join(carpeta, nombreArchivo), archivo.buffer);
      actualizarIndiceLogos(carpeta, nombreArchivo, sede.nombre);
    }
    return this.prisma.sede.update({
      where: { id: sede.id },
      data: { logoArchivo: nombreArchivo },
      select: { id: true, nombre: true, logoArchivo: true },
    });
  }

  /** Lee el logo guardado de una sede (para vista previa en Configuración). */
  async logoSedeArchivo(sedeId: string): Promise<{ buffer: Buffer; mime: string; nombre: string } | null> {
    const sede = await this.prisma.sede.findFirst({
      where: { id: sedeId, deletedAt: null },
      select: { logoArchivo: true },
    });
    if (!sede?.logoArchivo) return null;
    const nombre = basename(sede.logoArchivo);
    for (const carpeta of carpetasLogos()) {
      const ruta = join(carpeta, nombre);
      if (!existsSync(ruta)) continue;
      const buffer = readFileSync(ruta);
      const ext = nombre.split('.').pop()?.toLowerCase();
      const mime = ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg' : ext === 'webp' ? 'image/webp' : 'image/png';
      return { buffer, mime, nombre };
    }
    return null;
  }

  async crearUbicacion(sedeId: string, nombre: string, piso?: string, puesto?: string) {
    return this.prisma.ubicacion.create({
      data: { sedeId, nombre: nombre.trim(), piso: piso?.trim() || null, puesto: puesto?.trim() || null },
    });
  }

  /**
   * Áreas para elegir. Las comunes sirven en todas las sedes de la empresa; las propias de una sede solo salen
   * cuando se pide esa sede (`empresa`) o a quien la administra (`ambito`).
   */
  areas(filtros: { sedeId?: string; empresa?: EmpresaCod; ambito?: Ambito } = {}) {
    const { sedeId, empresa, ambito } = filtros;
    return this.prisma.area.findMany({
      where: {
        deletedAt: null,
        activo: true,
        ...deArea(ambito),
        ...(sedeId
          ? {
              OR: [
                { sedeId: null },
                { sedeId, empresaCod: null },
                ...(empresa ? [{ sedeId, empresaServidor: empresa.servidor, empresaCod: empresa.cod }] : []),
              ],
            }
          : {}),
      },
      orderBy: { nombre: 'asc' },
      include: { sede: { select: { id: true, nombre: true } } },
    });
  }

  async crearArea(
    nombre: string,
    donde: { sedeId?: string; empresa?: EmpresaCod },
    descripcion?: string,
    alcance?: EmpresaCod[] | null,
  ) {
    // Quien maneja solo algunas sedes agrega áreas en una de ellas; las comunes son del super administrador.
    if (alcance && (!donde.empresa || !estaEnAlcance(alcance, donde.empresa))) {
      throw new HttpException(
        { code: 'validation_error', message: 'Elige una de tus sedes.' },
        HttpStatus.BAD_REQUEST,
      );
    }
    let sedeId = donde.sedeId || null;
    if (donde.empresa) {
      const fila = await this.prisma.catalogoEmpresaEsculapio.findUnique({
        where: { servidor_cod: donde.empresa },
        select: { sedeId: true },
      });
      if (!fila?.sedeId) {
        throw new HttpException(
          { code: 'validation_error', message: 'Esa sede no está en la lista.' },
          HttpStatus.BAD_REQUEST,
        );
      }
      sedeId = fila.sedeId;
    }
    return this.prisma.area.create({
      data: {
        nombre: nombre.trim(),
        sedeId,
        empresaServidor: donde.empresa?.servidor ?? null,
        empresaCod: donde.empresa?.cod ?? null,
        descripcion: descripcion?.trim() || null,
      },
      include: { sede: { select: { id: true, nombre: true } } },
    });
  }

  async eliminarArea(id: string, alcance?: EmpresaCod[] | null) {
    const area = await this.prisma.area.findFirst({
      where: { id, deletedAt: null },
      select: { empresaServidor: true, empresaCod: true },
    });
    const suya = area && (!alcance || (area.empresaCod && estaEnAlcance(alcance, { servidor: area.empresaServidor, cod: area.empresaCod })));
    if (!suya) {
      throw new HttpException({ code: 'not_found', message: 'No se encontró el área.' }, HttpStatus.NOT_FOUND);
    }
    return this.prisma.area.update({
      where: { id },
      data: { activo: false, deletedAt: new Date() },
    });
  }

  tiposPersonal() {
    return this.prisma.tipoPersonal.findMany({ where: { deletedAt: null }, orderBy: { nombre: 'asc' } });
  }

  async crearTipoPersonal(entrada: {
    nombre: string;
    descripcion?: string;
    celularPermitido: boolean;
    canalPreferido: 'WEB' | 'WHATSAPP' | 'CORREO';
  }) {
    return this.prisma.tipoPersonal.create({
      data: {
        nombre: entrada.nombre.trim(),
        descripcion: entrada.descripcion?.trim() || null,
        celularPermitido: entrada.celularPermitido,
        canalPreferido: entrada.canalPreferido,
      },
    });
  }

  async editarTipoPersonal(id: string, entrada: { nombre?: string; celularPermitido?: boolean; activo?: boolean }) {
    return this.prisma.tipoPersonal.update({
      where: { id },
      data: {
        nombre: entrada.nombre?.trim(),
        celularPermitido: entrada.celularPermitido,
        activo: entrada.activo,
        deletedAt: entrada.activo === false ? new Date() : undefined,
      },
    });
  }

  prioridades() {
    return this.prisma.prioridad.findMany({
      where: { activo: true },
      orderBy: { codigo: 'asc' },
      include: { versiones: { orderBy: { version: 'desc' }, take: 5 } },
    });
  }

  async actualizarAns(
    id: string,
    usuarioId: string,
    entrada: {
      primeraRespuestaValor: number;
      primeraRespuestaUnidad: 'MINUTOS' | 'HORAS' | 'DIAS_HABILES';
      solucionValor: number;
      solucionUnidad: 'MINUTOS' | 'HORAS' | 'DIAS_HABILES';
    },
  ) {
    const actual = await this.prisma.prioridad.findUnique({ where: { id } });
    if (!actual) {
      throw new HttpException({ code: 'not_found', message: 'No se encontró la prioridad.' }, HttpStatus.NOT_FOUND);
    }
    const version = actual.version + 1;
    return this.prisma.$transaction(async (tx) => {
      await tx.ansVersion.create({
        data: {
          prioridadId: id,
          version,
          primeraRespuestaValor: entrada.primeraRespuestaValor,
          primeraRespuestaUnidad: entrada.primeraRespuestaUnidad,
          solucionValor: entrada.solucionValor,
          solucionUnidad: entrada.solucionUnidad,
          usuarioId,
        },
      });
      return tx.prioridad.update({
        where: { id },
        data: { ...entrada, version },
      });
    });
  }

  /** Sedes de Esculapio que puede elegir un administrador (todas las de la lista, o las suyas). */
  async sedesEsculapio(alcance?: EmpresaCod[] | null) {
    const filas = await this.prisma.catalogoEmpresaEsculapio.findMany({
      where: alcance ? { OR: paraFiltro(alcance) } : { oficial: true },
      orderBy: [{ nombre: 'asc' }, { cod: 'asc' }],
      select: { servidor: true, cod: true, nombre: true, sede: true },
    });
    return filas;
  }

  equipos(ambito?: Ambito) {
    return this.prisma.equipo.findMany({
      where: { deletedAt: null, ...deEquipo(ambito) },
      orderBy: { placa: 'asc' },
      select: { id: true, placa: true, tipo: true, sedeId: true },
      take: 100,
    });
  }

  async sincronizarEsculapioSimulado() {
    const creadas: string[] = [];
    const sinCambios: string[] = [];
    const conflictos: { nombre: string; codigoLocal: string | null; codigoRemoto: string }[] = [];
    for (const remota of SEDES_SIMULADAS) {
      const porCodigo = await this.prisma.sede.findFirst({
        where: { codigoEsculapio: remota.codigo, deletedAt: null },
      });
      const porNombre = await this.prisma.sede.findFirst({
        where: { nombre: remota.nombre, deletedAt: null },
      });
      if (porNombre && porNombre.codigoEsculapio && porNombre.codigoEsculapio !== remota.codigo) {
        conflictos.push({
          nombre: remota.nombre,
          codigoLocal: porNombre.codigoEsculapio,
          codigoRemoto: remota.codigo,
        });
        continue;
      }
      const sede =
        porCodigo ??
        (await this.prisma.sede.create({
          data: { nombre: remota.nombre, codigo: remota.codigo, codigoEsculapio: remota.codigo },
        }));
      if (porCodigo) {
        sinCambios.push(remota.nombre);
      } else {
        creadas.push(remota.nombre);
      }
      for (const ubicacion of remota.ubicaciones) {
        const existe = await this.prisma.ubicacion.findFirst({
          where: { sedeId: sede.id, nombre: ubicacion.nombre, deletedAt: null },
        });
        if (!existe) {
          await this.prisma.ubicacion.create({
            data: { sedeId: sede.id, nombre: ubicacion.nombre, piso: ubicacion.piso, puesto: ubicacion.puesto },
          });
        }
      }
    }
    return { origen: 'simulado', creadas, sinCambios, conflictos };
  }
}

function carpetasLogos(): string[] {
  const upload = resolve(process.env.UPLOAD_DIR ?? './uploads', 'logos-empresas');
  const web = resolve(process.env.WEB_DIST_DIR ?? join(__dirname, '../../../../web/dist'), 'logos-empresas');
  const publico = resolve(__dirname, '../../../../web/public/logos-empresas');
  return [...new Set([upload, web, publico])];
}

function actualizarIndiceLogos(carpeta: string, archivo: string, nombreSede: string) {
  const ruta = join(carpeta, 'empresas.json');
  let lista: { porDefecto?: string; empresas?: { logo: string; nombres: string[] }[] } = {
    porDefecto: 'sis.png',
    empresas: [{ logo: 'sis.png', nombres: ['SIS', 'Servicios Integrales en Sistemas'] }],
  };
  try {
    lista = JSON.parse(readFileSync(ruta, 'utf8')) as typeof lista;
  } catch {
    // Se crea el índice si aún no existe en esa carpeta.
  }
  const empresas = lista.empresas ?? [];
  const alias = nombreSede.trim();
  const clave = normalizarNombre(alias);
  const existente = empresas.find(
    (fila) => fila.logo === archivo || fila.nombres.some((n) => normalizarNombre(n) === clave),
  );
  if (existente) {
    existente.logo = basename(archivo);
    if (!existente.nombres.some((n) => normalizarNombre(n) === clave)) {
      existente.nombres.push(alias);
    }
  } else {
    empresas.push({ logo: basename(archivo), nombres: [alias] });
  }
  lista.empresas = empresas;
  if (!lista.porDefecto) lista.porDefecto = 'sis.png';
  writeFileSync(ruta, `${JSON.stringify(lista, null, 2)}\n`, 'utf8');
}

/** Opción de «Empresa activa» para una empresa de Esculapio: se identifica por servidor + código. */
function comoEmpresa(empresa: { servidor: string; cod: string; nombre: string }, sedeId: string) {
  return {
    id: `${empresa.servidor}|${empresa.cod}`,
    sedeId,
    nombre: empresa.nombre,
    codigo: null,
    codigoEsculapio: empresa.cod,
    cod: empresa.cod,
    servidor: empresa.servidor,
  };
}
