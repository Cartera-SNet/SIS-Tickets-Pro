import {
  Body,
  Controller,
  Get,
  HttpException,
  HttpStatus,
  Injectable,
  Module,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  Req,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import type { Request } from "express";
import { memoryStorage } from "multer";
import {
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from "class-validator";
import { Type } from "class-transformer";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import {
  estaEnAlcance,
  paraFiltro,
  sedeDeAlcance,
  uuidValido,
  type Ambito,
  type EmpresaCod,
} from "../auth/alcance-empresa";
import { deArea, deEquipo, dePersona, deSede } from "../auth/ambito";
import {
  buscarCodigo,
  buscarPersona,
  buscarPorNombre,
  buscarSede,
  dondeResponsables,
  esCampoResponsable,
  normalizar,
  type CodigoSede,
} from "./coincidencias";
import { AuthModule } from "../auth/auth.module";
import { CualquierPermiso, PermisoGuard } from "../auth/permiso.guard";
import { SesionGuard } from "../auth/sesion.guard";
import {
  esquemaMesaAyudaTi,
  leerInventarioExcel,
  slugifyInventario,
  type CampoSugeridoExcel,
} from "./excel-inventario";

const ROLES_SISTEMA = [
  "NINGUNO",
  "IDENTIFICADOR_PLACA",
  "IDENTIFICADOR_SERIAL",
  "TIPO_EQUIPO",
  "MARCA",
  "MODELO",
  "ESTADO",
  "SEDE",
  "AREA",
  "UBICACION",
] as const;

const TIPOS_CAMPO = ["TEXTO", "NUMERO", "FECHA", "LISTA", "BOOLEANO"] as const;

type RolSistema = (typeof ROLES_SISTEMA)[number];
type TipoCampo = (typeof TIPOS_CAMPO)[number];

class CampoDto {
  @IsOptional()
  @IsUUID()
  id?: string;

  @IsString()
  @MinLength(1)
  @MaxLength(60)
  clave!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(120)
  etiqueta!: string;

  @IsIn(TIPOS_CAMPO)
  tipo!: TipoCampo;

  @IsBoolean()
  obligatorio!: boolean;

  @IsOptional()
  opciones?: string[];

  @IsIn(ROLES_SISTEMA)
  rolSistema!: RolSistema;

  @IsInt()
  @Min(0)
  orden!: number;

  @IsOptional()
  @IsBoolean()
  activo?: boolean;
}

class GuardarCamposDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CampoDto)
  campos!: CampoDto[];
}

class CrearEmpresaDto {
  @IsString()
  @MinLength(2)
  @MaxLength(40)
  codigo!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(120)
  nombre!: string;

  @IsOptional()
  @IsArray()
  @IsUUID(undefined, { each: true })
  sedeIds?: string[];
}

class SedesEmpresaDto {
  @IsArray()
  @IsUUID(undefined, { each: true })
  sedeIds!: string[];
}

class ResponsableEquipoDto {
  @IsOptional()
  @IsUUID()
  responsableId?: string | null;
}

class CrearEsquemaDto {
  @IsUUID()
  empresaId!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(120)
  nombre!: string;
}

class CrearEquipoDinamicoDto {
  @IsUUID()
  esquemaId!: string;

  @IsOptional()
  @IsUUID()
  sedeId?: string;

  /** Sede de Esculapio (p. ej. Campbell + CCM) cuando la empresa tiene varias. */
  @IsOptional()
  @IsString()
  @MaxLength(80)
  empresaServidor?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  empresaCod?: string;

  @IsOptional()
  @IsUUID()
  responsableId?: string;

  @IsObject()
  valores!: Record<string, unknown>;
}

class ConfirmarImportDto {
  @IsUUID()
  esquemaId!: string;

  @IsObject()
  mapeo!: Record<string, string>;

  @IsArray()
  filas!: Record<string, unknown>[];

  @IsOptional()
  @IsBoolean()
  guardarMapeo?: boolean;

  @IsOptional()
  @IsUUID()
  sedeId?: string;

  /** Sede de Esculapio (p. ej. Campbell + CCM) cuando la empresa tiene varias. */
  @IsOptional()
  @IsString()
  @MaxLength(80)
  empresaServidor?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  empresaCod?: string;

  @IsOptional()
  @IsUUID()
  responsableId?: string;
}

type EsquemaCargado = Awaited<ReturnType<InventarioService["esquema"]>>;
type SedeInventario = {
  id: string;
  nombre: string;
  codigo: string | null;
  codigoEsculapio: string | null;
  empresaId: string | null;
  esExterna: boolean;
};
type PersonaInventario = {
  id: string;
  nombre: string;
  correoGoogle: string | null;
  correoNotificaciones: string | null;
  usuarioEsculapio: string | null;
  usuarioLocal: string | null;
  sedeId: string | null;
  areaId: string | null;
  esJefeArea: boolean;
};
/** Datos que se leen una sola vez por carga. */
type Contexto = {
  esquema: EsquemaCargado;
  sedes: SedeInventario[];
  /** Sedes de Esculapio que se pueden usar, ya recortadas a las de quien registra. */
  codigos: CodigoSede[];
  /** Las demás sedes: si el Excel trae una de estas, la fila no se registra en otra parte. */
  ajenos: CodigoSede[];
  /** Verdadero si quien registra solo maneja algunas sedes. */
  limitado: boolean;
  gente?: Prisma.UsuarioWhereInput;
  areas: {
    id: string;
    nombre: string;
    sedeId: string | null;
    sede?: { esExterna: boolean } | null;
  }[];
  ubicaciones: Map<string, { id: string; nombre: string }[]>;
  personas: Map<string, PersonaInventario[]>;
};

function slugify(texto: string) {
  return slugifyInventario(texto);
}

function valorTexto(valor: unknown): string {
  if (valor == null) return "";
  if (typeof valor === "string") return valor.trim();
  if (typeof valor === "number" || typeof valor === "boolean")
    return String(valor).trim();
  return "";
}

/** La sede de Esculapio que llegó en el formulario, si vino completa. */
function empresaPedida(entrada: {
  empresaServidor?: string;
  empresaCod?: string;
}): EmpresaCod | undefined {
  return entrada.empresaServidor && entrada.empresaCod
    ? { servidor: entrada.empresaServidor, cod: entrada.empresaCod }
    : undefined;
}

@Injectable()
export class InventarioService {
  constructor(private readonly prisma: PrismaService) {}

  empresas(ambito?: Ambito) {
    return this.prisma.empresa.findMany({
      where: {
        deletedAt: null,
        ...(ambito ? { sedes: { some: deSede(ambito) } } : {}),
      },
      orderBy: { nombre: "asc" },
      include: {
        _count: {
          select: {
            esquemas: true,
            sedes: true,
            equipos: ambito ? { where: deEquipo(ambito) } : true,
          },
        },
        sedes: {
          where: { deletedAt: null, ...deSede(ambito) },
          select: { id: true, nombre: true },
          orderBy: { nombre: "asc" },
        },
      },
    });
  }

  /** Sedes que se pueden vincular a una empresa de inventario. */
  async sedes(ambito?: Ambito) {
    const [sedes, codigos] = await Promise.all([
      this.prisma.sede.findMany({
        where: { deletedAt: null, activo: true, ...deSede(ambito) },
        orderBy: { nombre: "asc" },
        select: {
          id: true,
          nombre: true,
          codigoEsculapio: true,
          esExterna: true,
          empresaId: true,
          empresa: { select: { nombre: true } },
        },
      }),
      this.codigos(ambito),
    ]);
    // Cada empresa trae sus sedes de Esculapio (C30, CCM…): el equipo queda en una de ellas.
    return sedes.map((sede) => ({
      ...sede,
      codigos: codigos.filter((codigo) => codigo.sedeId === sede.id),
    }));
  }

  /** Sedes de Esculapio en las que se puede registrar un equipo. */
  private async codigos(ambito?: Ambito): Promise<CodigoSede[]> {
    const filas = await this.prisma.catalogoEmpresaEsculapio.findMany({
      where: {
        sedeId: { not: null },
        ...(ambito && typeof ambito !== "string"
          ? { OR: paraFiltro(ambito.empresas) }
          : {}),
      },
      orderBy: { cod: "asc" },
      select: {
        servidor: true,
        cod: true,
        nombre: true,
        sede: true,
        sedeId: true,
        oficial: true,
      },
    });
    // Con lista oficial valen solo las de la lista; una sede propia fuera de ella no se le quita a su administrador.
    const hayLista = filas.some((fila) => fila.oficial);
    return filas
      .filter((fila) => !hayLista || fila.oficial)
      .map(({ oficial: _oficial, ...fila }) => fila);
  }

  async guardarSedes(empresaId: string, sedeIds: string[]) {
    const empresa = await this.prisma.empresa.findFirst({
      where: { id: empresaId, deletedAt: null },
    });
    if (!empresa) {
      throw new HttpException(
        { code: "not_found", message: "No se encontró la empresa." },
        HttpStatus.NOT_FOUND,
      );
    }
    const ids = [...new Set(sedeIds)];
    await this.validarSedesLibres(ids, empresaId);
    await this.prisma.$transaction([
      this.prisma.sede.updateMany({
        where: { empresaId, id: { notIn: ids } },
        data: { empresaId: null },
      }),
      this.prisma.sede.updateMany({
        where: { id: { in: ids }, deletedAt: null },
        data: { empresaId },
      }),
    ]);
    return { empresaId, sedeIds: ids };
  }

  private async validarSedesLibres(ids: string[], empresaId?: string) {
    if (!ids.length) return;
    const sedes = await this.prisma.sede.findMany({
      where: { id: { in: ids }, deletedAt: null },
      select: {
        id: true,
        nombre: true,
        empresaId: true,
        empresa: { select: { deletedAt: true } },
      },
    });
    if (sedes.length !== ids.length) {
      throw new HttpException(
        { code: "validation_error", message: "Alguna sede no existe." },
        HttpStatus.BAD_REQUEST,
      );
    }
    const ocupada = sedes.find(
      (sede) =>
        sede.empresaId && sede.empresaId !== empresaId && !sede.empresa?.deletedAt,
    );
    if (ocupada) {
      throw new HttpException(
        {
          code: "conflict",
          message: `${ocupada.nombre} ya está vinculada a otra empresa de inventario.`,
        },
        HttpStatus.CONFLICT,
      );
    }
  }

  async crearEmpresa(entrada: CrearEmpresaDto) {
    const codigo = entrada.codigo.trim().toUpperCase();
    const existe = await this.prisma.empresa.findFirst({
      where: { codigo, deletedAt: null },
    });
    if (existe) {
      throw new HttpException(
        { code: "conflict", message: "Ya existe una empresa con ese código." },
        HttpStatus.CONFLICT,
      );
    }
    const sedeIds = [...new Set(entrada.sedeIds ?? [])];
    await this.validarSedesLibres(sedeIds);
    const empresa = await this.prisma.empresa.create({
      data: {
        codigo,
        nombre: entrada.nombre.trim(),
        ...(sedeIds.length
          ? { sedes: { connect: sedeIds.map((id) => ({ id })) } }
          : {}),
      },
    });
    const esquema = await this.crearEsquemaBase(
      empresa.id,
      `Inventario ${empresa.nombre}`,
    );
    return { empresa, esquema };
  }

  async esquemas(empresaId?: string, ambito?: Ambito) {
    return this.prisma.inventarioEsquema.findMany({
      where: {
        deletedAt: null,
        ...(empresaId ? { empresaId } : {}),
        ...(ambito ? { empresa: { sedes: { some: deSede(ambito) } } } : {}),
      },
      orderBy: { nombre: "asc" },
      include: {
        empresa: { select: { id: true, codigo: true, nombre: true } },
        campos: { where: { activo: true }, orderBy: { orden: "asc" } },
        _count: {
          select: { equipos: ambito ? { where: deEquipo(ambito) } : true },
        },
      },
    });
  }

  async esquema(id: string, ambito?: Ambito) {
    const esquema = await this.prisma.inventarioEsquema.findFirst({
      where: {
        id,
        deletedAt: null,
        ...(ambito ? { empresa: { sedes: { some: deSede(ambito) } } } : {}),
      },
      include: {
        empresa: { select: { id: true, codigo: true, nombre: true } },
        campos: { orderBy: { orden: "asc" } },
      },
    });
    if (!esquema) {
      throw new HttpException(
        { code: "not_found", message: "No se encontró el esquema." },
        HttpStatus.NOT_FOUND,
      );
    }
    return esquema;
  }

  async crearEsquema(entrada: CrearEsquemaDto) {
    const empresa = await this.prisma.empresa.findFirst({
      where: { id: entrada.empresaId, deletedAt: null },
    });
    if (!empresa) {
      throw new HttpException(
        { code: "not_found", message: "No se encontró la empresa." },
        HttpStatus.NOT_FOUND,
      );
    }
    return this.crearEsquemaBase(empresa.id, entrada.nombre.trim());
  }

  private async crearEsquemaBase(empresaId: string, nombre: string) {
    const esquema = await this.prisma.inventarioEsquema.create({
      data: { empresaId, nombre },
    });
    const base = esquemaMesaAyudaTi();
    await this.prisma.inventarioCampo.createMany({
      data: base.map((campo) => ({
        esquemaId: esquema.id,
        clave: campo.clave,
        etiqueta: campo.etiqueta,
        tipo: campo.tipo,
        obligatorio: campo.obligatorio,
        rolSistema: campo.rolSistema,
        orden: campo.orden,
        opciones: campo.opciones ?? Prisma.JsonNull,
      })),
    });
    return this.esquema(esquema.id);
  }

  private async reemplazarCampos(
    esquemaId: string,
    campos: CampoSugeridoExcel[],
  ) {
    await this.guardarCampos(
      esquemaId,
      campos.map((campo, indice) => ({
        clave: campo.clave,
        etiqueta: campo.etiqueta,
        tipo: campo.tipo,
        obligatorio: campo.obligatorio,
        opciones: campo.opciones,
        rolSistema: campo.rolSistema,
        orden: campo.orden ?? indice + 1,
        activo: true,
      })),
    );
  }

  async guardarCampos(esquemaId: string, campos: CampoDto[]) {
    await this.esquema(esquemaId);
    const claves = new Set<string>();
    const rolesUsados = new Set<string>();
    for (const campo of campos) {
      const clave = slugify(campo.clave || campo.etiqueta);
      if (!clave) {
        throw new HttpException(
          {
            code: "validation_error",
            message: "Cada campo necesita una clave válida.",
          },
          HttpStatus.BAD_REQUEST,
        );
      }
      if (claves.has(clave)) {
        throw new HttpException(
          { code: "validation_error", message: `Clave duplicada: ${clave}` },
          HttpStatus.BAD_REQUEST,
        );
      }
      claves.add(clave);
      if (campo.rolSistema !== "NINGUNO") {
        if (rolesUsados.has(campo.rolSistema)) {
          throw new HttpException(
            {
              code: "validation_error",
              message: `El rol de sistema ${campo.rolSistema} solo puede usarse en un campo.`,
            },
            HttpStatus.BAD_REQUEST,
          );
        }
        rolesUsados.add(campo.rolSistema);
      }
    }
    if (
      ![...rolesUsados].some(
        (rol) =>
          rol === "IDENTIFICADOR_PLACA" || rol === "IDENTIFICADOR_SERIAL",
      )
    ) {
      throw new HttpException(
        {
          code: "validation_error",
          message:
            "Marca al menos un campo como placa o serial (identificador).",
        },
        HttpStatus.BAD_REQUEST,
      );
    }
    if (!rolesUsados.has("TIPO_EQUIPO")) {
      throw new HttpException(
        {
          code: "validation_error",
          message: "Marca un campo como tipo de equipo para el preventivo.",
        },
        HttpStatus.BAD_REQUEST,
      );
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.inventarioCampo.deleteMany({ where: { esquemaId } });
      await tx.inventarioCampo.createMany({
        data: campos.map((campo, indice) => ({
          esquemaId,
          clave: slugify(campo.clave || campo.etiqueta),
          etiqueta: campo.etiqueta.trim(),
          tipo: campo.tipo,
          obligatorio: Boolean(campo.obligatorio),
          opciones: Array.isArray(campo.opciones)
            ? campo.opciones
            : Prisma.JsonNull,
          rolSistema: campo.rolSistema,
          orden: campo.orden ?? indice,
          activo: campo.activo ?? true,
        })),
      });
    });
    return this.esquema(esquemaId);
  }

  async listarEquipos(
    empresaId?: string,
    esquemaId?: string,
    ambito?: Ambito,
  ) {
    return this.prisma.equipo.findMany({
      where: {
        deletedAt: null,
        ...deEquipo(ambito),
        ...(empresaId ? { empresaId } : {}),
        ...(esquemaId ? { esquemaId } : {}),
      },
      orderBy: [{ placa: "asc" }, { serial: "asc" }],
      take: 300,
      select: {
        id: true,
        placa: true,
        serial: true,
        tipo: true,
        marca: true,
        modelo: true,
        estado: true,
        atributos: true,
        empresaId: true,
        esquemaId: true,
        empresaCod: true,
        sede: { select: { id: true, nombre: true } },
        area: { select: { id: true, nombre: true } },
        ubicacion: { select: { id: true, nombre: true } },
        responsable: { select: { id: true, nombre: true } },
        esquema: { select: { id: true, nombre: true } },
        empresa: { select: { id: true, codigo: true, nombre: true } },
      },
    });
  }

  private async contexto(
    esquema: EsquemaCargado,
    ambito?: Ambito,
  ): Promise<Contexto> {
    const limite = ambito && typeof ambito !== "string" ? ambito : undefined;
    const [sedes, areas, codigos] = await Promise.all([
      this.prisma.sede.findMany({
        where: {
          deletedAt: null,
          activo: true,
          OR: [{ empresaId: esquema.empresaId }, { empresaId: null }],
          ...deSede(limite),
        },
        orderBy: { nombre: "asc" },
        select: {
          id: true,
          nombre: true,
          codigo: true,
          codigoEsculapio: true,
          empresaId: true,
          esExterna: true,
        },
      }),
      this.prisma.area.findMany({
        where: { deletedAt: null, activo: true, ...deArea(limite) },
        select: {
          id: true,
          nombre: true,
          sedeId: true,
          sede: { select: { esExterna: true } },
        },
      }),
      this.codigos(),
    ]);
    // Solo cuentan las sedes de la empresa de este inventario.
    const propios = codigos.filter((codigo) => sedes.some((sede) => sede.id === codigo.sedeId));
    const permitido = (codigo: CodigoSede) => !limite || estaEnAlcance(limite.empresas, codigo);
    return {
      esquema,
      sedes,
      codigos: propios.filter(permitido),
      ajenos: codigos.filter((codigo) => !permitido(codigo)),
      limitado: Boolean(limite),
      gente: limite ? dePersona(limite.empresas) : undefined,
      areas,
      ubicaciones: new Map(),
      personas: new Map(),
    };
  }

  private async personasDe(ctx: Contexto, sede: SedeInventario) {
    const clave = sede.esExterna ? sede.id : "grupo";
    let personas = ctx.personas.get(clave);
    if (!personas) {
      personas = await this.prisma.usuario.findMany({
        where: { ...dondeResponsables(sede), ...(ctx.gente ?? {}) },
        orderBy: { nombre: "asc" },
        select: {
          id: true,
          nombre: true,
          correoGoogle: true,
          correoNotificaciones: true,
          usuarioEsculapio: true,
          usuarioLocal: true,
          sedeId: true,
          areaId: true,
          esJefeArea: true,
        },
      });
      ctx.personas.set(clave, personas);
    }
    return personas;
  }

  private async ubicacionesDe(ctx: Contexto, sedeId: string) {
    let filas = ctx.ubicaciones.get(sedeId);
    if (!filas) {
      filas = await this.prisma.ubicacion.findMany({
        where: { sedeId, deletedAt: null, activo: true },
        select: { id: true, nombre: true },
      });
      ctx.ubicaciones.set(sedeId, filas);
    }
    return filas;
  }

  private resolverSede(
    ctx: Contexto,
    valor: string,
    sedeIdExplicit?: string,
  ): SedeInventario {
    const { empresaId, empresa } = ctx.esquema;
    const propias = ctx.sedes.filter((sede) => sede.empresaId === empresaId);
    if (sedeIdExplicit) {
      const sede = ctx.sedes.find((item) => item.id === sedeIdExplicit);
      if (!sede) {
        throw new HttpException(
          { code: "not_found", message: "No se encontró la sede indicada." },
          HttpStatus.NOT_FOUND,
        );
      }
      return sede;
    }
    const texto = valor.trim();
    const esLaEmpresa =
      Boolean(texto) &&
      [empresa.nombre, empresa.codigo].some(
        (dato) => normalizar(dato) === normalizar(texto),
      );
    if (texto) {
      const sede = buscarSede(propias, texto) ?? buscarSede(ctx.sedes, texto);
      if (sede) return sede;
      if (!esLaEmpresa || propias.length !== 1) {
        throw new HttpException(
          {
            code: "validation_error",
            message: `No se reconoció la sede "${texto}". Elige una sede.`,
          },
          HttpStatus.BAD_REQUEST,
        );
      }
    }
    if (propias.length === 1) return propias[0];
    throw new HttpException(
      {
        code: "validation_error",
        message: propias.length
          ? "Elige la sede del equipo."
          : "Vincula primero una sede a esta empresa de inventario.",
      },
      HttpStatus.BAD_REQUEST,
    );
  }

  /** La sede de Esculapio del equipo; `null` en empresas externas, que no tienen. */
  private resolverCodigo(
    ctx: Contexto,
    sede: SedeInventario,
    pedida?: EmpresaCod,
  ): EmpresaCod | null {
    const opciones = ctx.codigos.filter((fila) => fila.sedeId === sede.id);
    const mensaje = (message: string) =>
      new HttpException(
        { code: "validation_error", message },
        HttpStatus.BAD_REQUEST,
      );
    if (pedida) {
      const elegida = opciones.find(
        (fila) => fila.servidor === pedida.servidor && fila.cod === pedida.cod,
      );
      if (!elegida) throw mensaje("No puedes registrar equipos en esa sede.");
      return elegida;
    }
    if (opciones.length === 1) return opciones[0];
    if (opciones.length > 1) {
      throw mensaje(
        `Indica la sede de ${sede.nombre}: ${opciones.map((fila) => fila.cod).join(", ")}.`,
      );
    }
    if (ctx.limitado) throw mensaje("No puedes registrar equipos en esa sede.");
    return null;
  }

  /** Dónde queda el equipo: la empresa y, si tiene varias, su sede. */
  private resolverDestino(
    ctx: Contexto,
    texto: string,
    opciones: {
      sedeId?: string;
      empresa?: EmpresaCod;
      sedeRespaldo?: string;
      empresaRespaldo?: EmpresaCod;
    },
  ): { sede: SedeInventario; empresa: EmpresaCod | null } {
    const respaldo = () => {
      const sede = this.resolverSede(ctx, "", opciones.sedeRespaldo);
      return {
        sede,
        empresa: this.resolverCodigo(ctx, sede, opciones.empresaRespaldo),
      };
    };
    if (opciones.sedeId) {
      const sede = this.resolverSede(ctx, "", opciones.sedeId);
      return { sede, empresa: this.resolverCodigo(ctx, sede, opciones.empresa) };
    }
    const porCodigo = buscarCodigo(ctx.codigos, texto);
    const suSede = ctx.sedes.find((sede) => sede.id === porCodigo?.sedeId);
    if (porCodigo && suSede) return { sede: suSede, empresa: porCodigo };
    if (buscarCodigo(ctx.ajenos, texto)) {
      throw new HttpException(
        { code: "validation_error", message: `No manejas la sede «${texto}».` },
        HttpStatus.BAD_REQUEST,
      );
    }
    let sede: SedeInventario;
    try {
      sede = this.resolverSede(ctx, texto);
    } catch (error) {
      if (!opciones.sedeRespaldo) throw error;
      return respaldo();
    }
    // El Excel dice la empresa y la sede de respaldo dice cuál de las suyas.
    if (opciones.sedeRespaldo === sede.id && opciones.empresaRespaldo)
      return respaldo();
    return { sede, empresa: this.resolverCodigo(ctx, sede) };
  }

  private async mapearValoresAEquipo(
    ctx: Contexto,
    valores: Record<string, unknown>,
    opciones: {
      sedeId?: string;
      empresa?: EmpresaCod;
      empresaRespaldo?: EmpresaCod;
      sedeRespaldo?: string;
      responsableId?: string;
      importacion?: boolean;
      responsableTexto?: string;
    },
  ) {
    const esquema = ctx.esquema;
    const atributos: Record<string, unknown> = {};
    let placa = "";
    let serial = "";
    let tipo = "";
    let marca = "";
    let modelo = "";
    let estado = "Operativo";
    let sedeTexto = "";
    let claveSede = "";
    let areaTexto = "";
    let ubicacionTexto = "";
    let responsableTexto = opciones.responsableTexto ?? "";

    for (const campo of esquema.campos.filter((item) => item.activo)) {
      const crudo = valores[campo.clave];
      const texto = valorTexto(crudo);
      if (campo.obligatorio && !texto && campo.rolSistema !== "SEDE") {
        throw new HttpException(
          {
            code: "validation_error",
            message: `Completa el campo obligatorio: ${campo.etiqueta}.`,
          },
          HttpStatus.BAD_REQUEST,
        );
      }
      atributos[campo.clave] = crudo ?? null;
      if (campo.rolSistema === "NINGUNO" && texto && esCampoResponsable(campo)) {
        responsableTexto = texto;
      }
      switch (campo.rolSistema) {
        case "IDENTIFICADOR_PLACA":
          placa = texto;
          break;
        case "IDENTIFICADOR_SERIAL":
          serial = texto;
          break;
        case "TIPO_EQUIPO":
          tipo = texto;
          break;
        case "MARCA":
          marca = texto;
          break;
        case "MODELO":
          modelo = texto;
          break;
        case "ESTADO":
          if (texto) estado = texto;
          break;
        case "SEDE":
          sedeTexto = texto;
          claveSede = campo.clave;
          break;
        case "AREA":
          areaTexto = texto;
          break;
        case "UBICACION":
          ubicacionTexto = texto;
          break;
        default:
          break;
      }
    }

    if (!placa && !serial) {
      throw new HttpException(
        {
          code: "validation_error",
          message: "El equipo necesita placa o serial.",
        },
        HttpStatus.BAD_REQUEST,
      );
    }
    if (!tipo) {
      throw new HttpException(
        {
          code: "validation_error",
          message: "El equipo necesita tipo para el preventivo.",
        },
        HttpStatus.BAD_REQUEST,
      );
    }

    const { sede, empresa } = this.resolverDestino(ctx, sedeTexto, opciones);
    if (claveSede && (!sedeTexto || uuidValido(sedeTexto))) {
      atributos[claveSede] = empresa
        ? `${empresa.cod} - ${sede.nombre}`
        : sede.nombre;
    }

    // Área y ubicación se buscan por nombre; si no existen, el texto queda en los datos del equipo.
    const areasDeSede = [
      ...ctx.areas.filter((area) => area.sedeId === sede.id),
      ...(sede.esExterna
        ? []
        : [
            ...ctx.areas.filter((area) => !area.sedeId),
            ...ctx.areas.filter(
              (area) => area.sedeId && area.sedeId !== sede.id && !area.sede?.esExterna,
            ),
          ]),
    ];
    const area = areaTexto ? buscarPorNombre(areasDeSede, areaTexto) : undefined;
    const ubicacion = ubicacionTexto
      ? buscarPorNombre(await this.ubicacionesDe(ctx, sede.id), ubicacionTexto)
      : undefined;

    const personas = await this.personasDe(ctx, sede);
    let responsable = responsableTexto
      ? buscarPersona(personas, responsableTexto)
      : undefined;
    if (!responsable && opciones.responsableId) {
      responsable = personas.find((p) => p.id === opciones.responsableId);
      if (!responsable && !opciones.importacion) {
        throw new HttpException(
          {
            code: "validation_error",
            message: "Esa persona no puede ser responsable de este equipo.",
          },
          HttpStatus.BAD_REQUEST,
        );
      }
    }
    if (!responsable && area) {
      const jefes = personas.filter(
        (p) => p.esJefeArea && p.areaId === area.id && p.sedeId === sede.id,
      );
      if (jefes.length === 1) responsable = jefes[0];
    }

    return {
      empresaId: esquema.empresaId,
      esquemaId: esquema.id,
      placa: placa || null,
      serial: serial || null,
      tipo,
      marca: marca || null,
      modelo: modelo || null,
      estado,
      sedeId: sede.id,
      empresaServidor: empresa?.servidor ?? null,
      empresaCod: empresa?.cod ?? null,
      areaId: area?.id ?? null,
      ubicacionId: ubicacion?.id ?? null,
      responsableId: responsable?.id ?? null,
      atributos: atributos as Prisma.InputJsonValue,
    };
  }

  /** Con `ambito` el equipo solo se crea en su empresa (externos) o en las sedes que maneja (administrador). */
  async crearEquipo(entrada: CrearEquipoDinamicoDto, ambito?: Ambito) {
    const esquema = await this.esquema(entrada.esquemaId, ambito);
    const ctx = await this.contexto(esquema, ambito);
    const soloSede = typeof ambito === "string" ? ambito : undefined;
    const data = await this.mapearValoresAEquipo(ctx, entrada.valores, {
      sedeId: soloSede ?? entrada.sedeId,
      empresa: soloSede ? undefined : empresaPedida(entrada),
      responsableId: entrada.responsableId,
    });
    return this.prisma.equipo.create({ data });
  }

  async responsables(sedeId: string, empresas?: EmpresaCod[]) {
    const sede = await this.prisma.sede.findFirst({
      where: {
        deletedAt: null,
        ...deSede(empresas ? { empresas, sedeId } : sedeId),
      },
      select: { id: true, esExterna: true },
    });
    if (!sede) {
      throw new HttpException(
        { code: "not_found", message: "No se encontró la sede." },
        HttpStatus.NOT_FOUND,
      );
    }
    const personas = await this.prisma.usuario.findMany({
      where: {
        ...dondeResponsables(sede),
        ...(empresas ? dePersona(empresas) : {}),
      },
      orderBy: { nombre: "asc" },
      select: { id: true, nombre: true, sedeId: true, esJefeArea: true },
    });
    const peso = (p: { sedeId: string | null; esJefeArea: boolean }) =>
      (p.sedeId === sede.id ? 0 : 2) + (p.esJefeArea ? 0 : 1);
    return personas
      .sort((a, b) => peso(a) - peso(b))
      .map((p) => ({ id: p.id, nombre: p.nombre, esJefeArea: p.esJefeArea }));
  }

  async asignarResponsable(
    equipoId: string,
    responsableId: string | null | undefined,
    ambito?: Ambito,
  ) {
    const equipo = await this.prisma.equipo.findFirst({
      where: {
        id: equipoId,
        deletedAt: null,
        ...deEquipo(ambito),
      },
      select: { id: true, sede: { select: { id: true, esExterna: true } } },
    });
    if (!equipo) {
      throw new HttpException(
        { code: "not_found", message: "No se encontró el equipo." },
        HttpStatus.NOT_FOUND,
      );
    }
    if (responsableId) {
      const persona = await this.prisma.usuario.findFirst({
        where: {
          id: responsableId,
          ...dondeResponsables(equipo.sede),
          ...(ambito && typeof ambito !== "string"
            ? dePersona(ambito.empresas)
            : {}),
        },
        select: { id: true },
      });
      if (!persona) {
        throw new HttpException(
          {
            code: "validation_error",
            message: "Esa persona no puede ser responsable de este equipo.",
          },
          HttpStatus.BAD_REQUEST,
        );
      }
    }
    return this.prisma.equipo.update({
      where: { id: equipo.id },
      data: { responsableId: responsableId ?? null },
      select: { id: true, responsable: { select: { id: true, nombre: true } } },
    });
  }

  async previsualizarExcel(
    buffer: Buffer,
    esquemaId: string,
    opciones: {
      hoja?: string;
      reemplazarEsquema?: boolean;
      ambito?: Ambito;
    } = {},
  ) {
    // Con límite, solo se previsualizan esquemas de sus empresas.
    if (opciones.ambito) await this.esquema(esquemaId, opciones.ambito);
    let leido;
    try {
      leido = leerInventarioExcel(buffer, opciones.hoja);
    } catch (error) {
      throw new HttpException(
        {
          code: "validation_error",
          message:
            error instanceof Error
              ? error.message
              : "No se pudo leer el Excel.",
        },
        HttpStatus.BAD_REQUEST,
      );
    }
    if (!leido.filas.length) {
      throw new HttpException(
        {
          code: "validation_error",
          message: `La hoja "${leido.hojaUsada}" no tiene filas de datos.`,
        },
        HttpStatus.BAD_REQUEST,
      );
    }

    if (opciones.reemplazarEsquema) {
      await this.reemplazarCampos(esquemaId, leido.camposSugeridos);
    }

    const esquema = await this.prisma.inventarioEsquema.findFirst({
      where: { id: esquemaId, deletedAt: null },
      include: {
        campos: { where: { activo: true }, orderBy: { orden: "asc" } },
      },
    });
    if (!esquema) {
      throw new HttpException(
        { code: "not_found", message: "No se encontró el esquema." },
        HttpStatus.NOT_FOUND,
      );
    }

    const mapeoGuardado = (esquema.mapeoExcel ?? {}) as Record<string, string>;
    const sugerido: Record<string, string> = { ...mapeoGuardado };
    for (const encabezado of leido.encabezados) {
      if (sugerido[encabezado] && sugerido[encabezado] !== "__ignorar")
        continue;
      const slug = slugify(encabezado);
      const porClave = esquema.campos.find((campo) => campo.clave === slug);
      const porEtiqueta = esquema.campos.find(
        (campo) => slugify(campo.etiqueta) === slug,
      );
      const porSugerido = leido.camposSugeridos.find(
        (campo) => slugify(campo.etiqueta) === slug,
      );
      if (porClave) sugerido[encabezado] = porClave.clave;
      else if (porEtiqueta) sugerido[encabezado] = porEtiqueta.clave;
      else if (porSugerido) sugerido[encabezado] = porSugerido.clave;
    }

    return {
      esquemaId,
      hojas: leido.hojas,
      hojaUsada: leido.hojaUsada,
      filaEncabezado: leido.filaEncabezado,
      encabezados: leido.encabezados,
      mapeoSugerido: sugerido,
      campos: esquema.campos,
      camposSugeridos: leido.camposSugeridos,
      totalFilas: leido.totalFilas,
      muestra: leido.muestra,
      filas: leido.filas,
      esquemaReemplazado: Boolean(opciones.reemplazarEsquema),
    };
  }

  /**
   * `ambito`: personas externas solo importan a su empresa y un administrador, a las sedes que maneja.
   * `puedeGuardarMapeo`: guardar el mapeo cambia el esquema para todos, por eso es solo de quien edita catálogos.
   */
  async confirmarImportacion(
    entrada: ConfirmarImportDto,
    ambito?: Ambito,
    puedeGuardarMapeo = true,
  ) {
    const soloSede = typeof ambito === "string" ? ambito : undefined;
    const esquema = await this.esquema(entrada.esquemaId, ambito);
    if (entrada.guardarMapeo && puedeGuardarMapeo) {
      await this.prisma.inventarioEsquema.update({
        where: { id: esquema.id },
        data: { mapeoExcel: entrada.mapeo as Prisma.InputJsonValue },
      });
    }
    const creados: string[] = [];
    const errores: { fila: number; mensaje: string }[] = [];
    if (!entrada.filas.length) return { creados: 0, errores };
    const ctx = await this.contexto(esquema, ambito);
    const empresaRespaldo = empresaPedida(entrada);
    if (entrada.sedeId && !soloSede) {
      const sede = this.resolverSede(ctx, "", entrada.sedeId);
      if (empresaRespaldo) this.resolverCodigo(ctx, sede, empresaRespaldo);
    }
    const columnaResponsable = Object.keys(entrada.filas[0] ?? {}).find(
      (encabezado) =>
        esCampoResponsable({ clave: slugify(encabezado), etiqueta: encabezado }),
    );
    let indice = 1;
    for (const fila of entrada.filas) {
      indice += 1;
      try {
        const valores: Record<string, unknown> = {};
        for (const [encabezado, claveCampo] of Object.entries(entrada.mapeo)) {
          if (!claveCampo || claveCampo === "__ignorar") continue;
          valores[claveCampo] = fila[encabezado];
        }
        const data = await this.mapearValoresAEquipo(ctx, valores, {
          sedeId: soloSede,
          sedeRespaldo: soloSede ? undefined : entrada.sedeId,
          empresaRespaldo: soloSede ? undefined : empresaRespaldo,
          responsableId: entrada.responsableId,
          importacion: true,
          responsableTexto: columnaResponsable
            ? valorTexto(fila[columnaResponsable])
            : undefined,
        });
        const equipo = await this.prisma.equipo.create({ data });
        creados.push(equipo.id);
      } catch (error) {
        errores.push({
          fila: indice,
          mensaje:
            error instanceof HttpException
              ? String(
                  (error.getResponse() as { message?: string }).message ??
                    error.message,
                )
              : "Fila inválida",
        });
      }
    }
    return { creados: creados.length, errores };
  }

  async vincularSede(sedeId: string, empresaId: string) {
    const [sede, empresa] = await Promise.all([
      this.prisma.sede.findFirst({ where: { id: sedeId, deletedAt: null } }),
      this.prisma.empresa.findFirst({
        where: { id: empresaId, deletedAt: null },
      }),
    ]);
    if (!sede || !empresa) {
      throw new HttpException(
        { code: "not_found", message: "Sede o empresa no encontrada." },
        HttpStatus.NOT_FOUND,
      );
    }
    return this.prisma.sede.update({
      where: { id: sedeId },
      data: { empresaId },
    });
  }
}

@Controller("api/inventario")
@UseGuards(SesionGuard, PermisoGuard)
export class InventarioController {
  constructor(private readonly inventario: InventarioService) {}

  @Get("empresas")
  @CualquierPermiso("catalogos.editar", "preventivo.ejecutar", "reportes.ver")
  empresas(@Req() peticion: Request, @Query("sede") sede?: string) {
    return this.inventario.empresas(sedeDeAlcance(peticion.usuario!, sede));
  }

  @Post("empresas")
  @CualquierPermiso("catalogos.editar")
  crearEmpresa(@Body() cuerpo: CrearEmpresaDto) {
    return this.inventario.crearEmpresa(cuerpo);
  }

  @Get("esquemas")
  @CualquierPermiso("catalogos.editar", "preventivo.ejecutar", "reportes.ver")
  esquemas(
    @Req() peticion: Request,
    @Query("empresaId") empresaId?: string,
    @Query("sede") sede?: string,
  ) {
    return this.inventario.esquemas(
      empresaId,
      sedeDeAlcance(peticion.usuario!, sede),
    );
  }

  @Get("esquemas/:id")
  @CualquierPermiso("catalogos.editar", "preventivo.ejecutar", "reportes.ver")
  esquema(@Req() peticion: Request, @Param("id", ParseUUIDPipe) id: string) {
    const usuario = peticion.usuario!;
    return this.inventario.esquema(
      id,
      sedeDeAlcance(usuario),
    );
  }

  @Post("esquemas")
  @CualquierPermiso("catalogos.editar")
  crearEsquema(@Body() cuerpo: CrearEsquemaDto) {
    return this.inventario.crearEsquema(cuerpo);
  }

  @Put("esquemas/:id/campos")
  @CualquierPermiso("catalogos.editar")
  guardarCampos(
    @Param("id", ParseUUIDPipe) id: string,
    @Body() cuerpo: GuardarCamposDto,
  ) {
    return this.inventario.guardarCampos(id, cuerpo.campos);
  }

  @Get("equipos")
  @CualquierPermiso("catalogos.editar", "preventivo.ejecutar", "reportes.ver")
  equipos(
    @Req() peticion: Request,
    @Query("empresaId") empresaId?: string,
    @Query("esquemaId") esquemaId?: string,
    @Query("sede") sede?: string,
  ) {
    return this.inventario.listarEquipos(
      empresaId,
      esquemaId,
      sedeDeAlcance(peticion.usuario!, sede),
    );
  }

  @Post("equipos")
  @CualquierPermiso("catalogos.editar", "preventivo.ejecutar")
  crearEquipo(
    @Req() peticion: Request,
    @Body() cuerpo: CrearEquipoDinamicoDto,
  ) {
    const usuario = peticion.usuario!;
    return this.inventario.crearEquipo(
      cuerpo,
      sedeDeAlcance(usuario),
    );
  }

  @Get("sedes")
  @CualquierPermiso("catalogos.editar", "preventivo.ejecutar")
  async sedes(@Req() peticion: Request) {
    return this.inventario.sedes(sedeDeAlcance(peticion.usuario!));
  }

  @Put("empresas/:id/sedes")
  @CualquierPermiso("catalogos.editar")
  guardarSedes(
    @Param("id", ParseUUIDPipe) id: string,
    @Body() cuerpo: SedesEmpresaDto,
  ) {
    return this.inventario.guardarSedes(id, cuerpo.sedeIds);
  }

  @Get("responsables")
  @CualquierPermiso("catalogos.editar", "preventivo.ejecutar")
  responsables(@Req() peticion: Request, @Query("sede") sede?: string) {
    const ambito = sedeDeAlcance(peticion.usuario!, sede);
    const sedeId = typeof ambito === "string" ? ambito : ambito?.sedeId;
    if (!sedeId) {
      throw new HttpException(
        { code: "validation_error", message: "Elige la sede." },
        HttpStatus.BAD_REQUEST,
      );
    }
    return this.inventario.responsables(
      sedeId,
      typeof ambito === "string" ? undefined : ambito?.empresas,
    );
  }

  @Patch("equipos/:id/responsable")
  @CualquierPermiso("catalogos.editar", "preventivo.ejecutar")
  asignarResponsable(
    @Req() peticion: Request,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() cuerpo: ResponsableEquipoDto,
  ) {
    const usuario = peticion.usuario!;
    return this.inventario.asignarResponsable(
      id,
      cuerpo.responsableId,
      sedeDeAlcance(usuario),
    );
  }

  @Post("importar/preview")
  @CualquierPermiso("catalogos.editar", "preventivo.ejecutar")
  @UseInterceptors(
    FileInterceptor("archivo", {
      storage: memoryStorage(),
      limits: { fileSize: 8 * 1024 * 1024 },
    }),
  )
  preview(
    @Req() peticion: Request,
    @UploadedFile() archivo: Express.Multer.File | undefined,
    @Body()
    cuerpo: {
      esquemaId?: string;
      hoja?: string;
      reemplazarEsquema?: string | boolean;
    },
  ) {
    if (!archivo?.buffer?.length) {
      throw new HttpException(
        {
          code: "validation_error",
          message: "Adjunta un Excel (.xlsx o .xls).",
        },
        HttpStatus.BAD_REQUEST,
      );
    }
    if (!cuerpo.esquemaId) {
      throw new HttpException(
        { code: "validation_error", message: "Indica el esquema destino." },
        HttpStatus.BAD_REQUEST,
      );
    }
    const reemplazar =
      cuerpo.reemplazarEsquema === true ||
      cuerpo.reemplazarEsquema === "true" ||
      cuerpo.reemplazarEsquema === "1";
    // Cambiar las columnas del esquema afecta a todos: solo quien edita catálogos.
    if (
      reemplazar &&
      !peticion.usuario!.permisos.includes("catalogos.editar")
    ) {
      throw new HttpException(
        {
          code: "forbidden",
          message:
            "Solo un administrador puede cambiar las columnas del esquema.",
        },
        HttpStatus.FORBIDDEN,
      );
    }
    return this.inventario.previsualizarExcel(
      archivo.buffer,
      cuerpo.esquemaId,
      {
        hoja: cuerpo.hoja,
        reemplazarEsquema: reemplazar,
        ambito: sedeDeAlcance(peticion.usuario!),
      },
    );
  }

  @Post("importar/confirmar")
  @CualquierPermiso("catalogos.editar", "preventivo.ejecutar")
  confirmar(@Req() peticion: Request, @Body() cuerpo: ConfirmarImportDto) {
    const usuario = peticion.usuario!;
    return this.inventario.confirmarImportacion(
      cuerpo,
      sedeDeAlcance(usuario),
      usuario.permisos.includes("catalogos.editar"),
    );
  }

  @Patch("sedes/:id/empresa")
  @CualquierPermiso("catalogos.editar")
  vincularSede(
    @Param("id", ParseUUIDPipe) id: string,
    @Body() cuerpo: { empresaId: string },
  ) {
    return this.inventario.vincularSede(id, cuerpo.empresaId);
  }
}

@Module({
  imports: [AuthModule],
  controllers: [InventarioController],
  providers: [InventarioService],
  exports: [InventarioService],
})
export class InventarioModule {}
