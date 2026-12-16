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
import { sedeDeAlcance } from "../auth/alcance-empresa";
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
}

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

@Injectable()
export class InventarioService {
  constructor(private readonly prisma: PrismaService) {}

  empresas(sedeId?: string) {
    return this.prisma.empresa.findMany({
      where: {
        deletedAt: null,
        ...(sedeId ? { sedes: { some: { id: sedeId } } } : {}),
      },
      orderBy: { nombre: "asc" },
      include: {
        _count: { select: { esquemas: true, sedes: true, equipos: true } },
      },
    });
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
    const empresa = await this.prisma.empresa.create({
      data: { codigo, nombre: entrada.nombre.trim() },
    });
    const esquema = await this.crearEsquemaBase(
      empresa.id,
      `Inventario ${empresa.nombre}`,
    );
    return { empresa, esquema };
  }

  async esquemas(empresaId?: string, sedeId?: string) {
    return this.prisma.inventarioEsquema.findMany({
      where: {
        deletedAt: null,
        ...(empresaId ? { empresaId } : {}),
        ...(sedeId ? { empresa: { sedes: { some: { id: sedeId } } } } : {}),
      },
      orderBy: { nombre: "asc" },
      include: {
        empresa: { select: { id: true, codigo: true, nombre: true } },
        campos: { where: { activo: true }, orderBy: { orden: "asc" } },
        _count: { select: { equipos: true } },
      },
    });
  }

  async esquema(id: string, sedeId?: string) {
    const esquema = await this.prisma.inventarioEsquema.findFirst({
      where: {
        id,
        deletedAt: null,
        ...(sedeId ? { empresa: { sedes: { some: { id: sedeId } } } } : {}),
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

  async listarEquipos(empresaId?: string, esquemaId?: string, sedeId?: string) {
    return this.prisma.equipo.findMany({
      where: {
        deletedAt: null,
        ...(sedeId ? { sedeId } : {}),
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
        sede: { select: { id: true, nombre: true } },
        area: { select: { id: true, nombre: true } },
        ubicacion: { select: { id: true, nombre: true } },
        esquema: { select: { id: true, nombre: true } },
        empresa: { select: { id: true, codigo: true, nombre: true } },
      },
    });
  }

  private async resolverSede(
    empresaId: string,
    valor: string,
    sedeIdExplicit?: string,
  ) {
    if (sedeIdExplicit) {
      const sede = await this.prisma.sede.findFirst({
        where: {
          id: sedeIdExplicit,
          deletedAt: null,
          OR: [{ empresaId }, { empresaId: null }],
        },
      });
      if (!sede) {
        throw new HttpException(
          { code: "not_found", message: "No se encontró la sede indicada." },
          HttpStatus.NOT_FOUND,
        );
      }
      return sede;
    }
    const texto = valor.trim();
    if (!texto) {
      const primera = await this.prisma.sede.findFirst({
        where: { deletedAt: null, OR: [{ empresaId }, { empresaId: null }] },
        orderBy: { nombre: "asc" },
      });
      if (!primera) {
        throw new HttpException(
          {
            code: "not_found",
            message: "No hay sedes para asociar el equipo.",
          },
          HttpStatus.NOT_FOUND,
        );
      }
      return primera;
    }
    const sede = await this.prisma.sede.findFirst({
      where: {
        deletedAt: null,
        OR: [{ empresaId }, { empresaId: null }],
        AND: {
          OR: [
            { id: texto },
            { nombre: { equals: texto, mode: "insensitive" } },
            { codigo: { equals: texto, mode: "insensitive" } },
          ],
        },
      },
    });
    if (!sede) {
      throw new HttpException(
        {
          code: "validation_error",
          message: `No se reconoció la sede "${texto}".`,
        },
        HttpStatus.BAD_REQUEST,
      );
    }
    return sede;
  }

  private async mapearValoresAEquipo(
    esquemaId: string,
    valores: Record<string, unknown>,
    sedeIdExplicit?: string,
  ) {
    const esquema = await this.esquema(esquemaId);
    const atributos: Record<string, unknown> = {};
    let placa = "";
    let serial = "";
    let tipo = "";
    let marca = "";
    let modelo = "";
    let estado = "Operativo";
    let sedeTexto = "";
    let areaId: string | undefined;
    let ubicacionId: string | undefined;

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
          break;
        case "AREA":
          if (texto) areaId = texto;
          break;
        case "UBICACION":
          if (texto) ubicacionId = texto;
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

    const sede = await this.resolverSede(
      esquema.empresaId,
      sedeTexto,
      sedeIdExplicit,
    );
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
      areaId: areaId || null,
      ubicacionId: ubicacionId || null,
      atributos: atributos as Prisma.InputJsonValue,
    };
  }

  /** Con `soloSede` (personas de una empresa externa) el equipo solo se crea en su empresa. */
  async crearEquipo(entrada: CrearEquipoDinamicoDto, soloSede?: string) {
    if (soloSede) await this.esquema(entrada.esquemaId, soloSede);
    const data = await this.mapearValoresAEquipo(
      entrada.esquemaId,
      entrada.valores,
      soloSede ?? entrada.sedeId,
    );
    return this.prisma.equipo.create({ data });
  }

  async previsualizarExcel(
    buffer: Buffer,
    esquemaId: string,
    opciones: {
      hoja?: string;
      reemplazarEsquema?: boolean;
      soloSede?: string;
    } = {},
  ) {
    // Personas de una empresa externa solo previsualizan esquemas de su empresa.
    if (opciones.soloSede) await this.esquema(esquemaId, opciones.soloSede);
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
   * `soloSede`: personas de una empresa externa solo importan a su empresa.
   * `puedeGuardarMapeo`: guardar el mapeo cambia el esquema para todos, por eso es solo de quien edita catálogos.
   */
  async confirmarImportacion(
    entrada: ConfirmarImportDto,
    soloSede?: string,
    puedeGuardarMapeo = true,
  ) {
    const esquema = await this.esquema(entrada.esquemaId, soloSede);
    if (entrada.guardarMapeo && puedeGuardarMapeo) {
      await this.prisma.inventarioEsquema.update({
        where: { id: esquema.id },
        data: { mapeoExcel: entrada.mapeo as Prisma.InputJsonValue },
      });
    }
    const creados: string[] = [];
    const errores: { fila: number; mensaje: string }[] = [];
    let indice = 1;
    for (const fila of entrada.filas) {
      indice += 1;
      try {
        const valores: Record<string, unknown> = {};
        for (const [encabezado, claveCampo] of Object.entries(entrada.mapeo)) {
          if (!claveCampo || claveCampo === "__ignorar") continue;
          valores[claveCampo] = fila[encabezado];
        }
        const equipo = await this.crearEquipo(
          { esquemaId: esquema.id, valores },
          soloSede,
        );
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
      usuario.externa ? sedeDeAlcance(usuario) : undefined,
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
      usuario.externa ? sedeDeAlcance(usuario) : undefined,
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
        soloSede: peticion.usuario!.externa
          ? sedeDeAlcance(peticion.usuario!)
          : undefined,
      },
    );
  }

  @Post("importar/confirmar")
  @CualquierPermiso("catalogos.editar", "preventivo.ejecutar")
  confirmar(@Req() peticion: Request, @Body() cuerpo: ConfirmarImportDto) {
    const usuario = peticion.usuario!;
    return this.inventario.confirmarImportacion(
      cuerpo,
      usuario.externa ? sedeDeAlcance(usuario) : undefined,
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
