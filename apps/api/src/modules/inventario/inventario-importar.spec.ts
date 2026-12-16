import "reflect-metadata";
import { InventarioController, InventarioService } from "./inventario.module";

const MIA = "22222222-2222-4222-8222-222222222222";
const ESQUEMA = "33333333-3333-4333-8333-333333333333";

function permisosDe(metodo: "preview" | "confirmar"): string[] {
  // CualquierPermiso guarda la lista en los metadatos del método.
  const claves = Reflect.getMetadataKeys(
    InventarioController.prototype[metodo],
  );
  const lista = claves.flatMap((clave) => {
    const valor = Reflect.getMetadata(
      clave,
      InventarioController.prototype[metodo],
    );
    return Array.isArray(valor) && valor.every((x) => typeof x === "string")
      ? valor
      : [];
  });
  return lista as string[];
}

describe("importar Excel al inventario", () => {
  it("lo puede usar el técnico (preventivo.ejecutar) y quien edita catálogos", () => {
    for (const metodo of ["preview", "confirmar"] as const) {
      const permisos = permisosDe(metodo);
      expect(permisos).toEqual(
        expect.arrayContaining(["catalogos.editar", "preventivo.ejecutar"]),
      );
    }
  });

  it("el técnico no puede cambiar las columnas del esquema", () => {
    const servicio = { previsualizarExcel: jest.fn() };
    const controlador = new InventarioController(servicio as never);
    const archivo = { buffer: Buffer.from("x") } as never;
    const peticion = {
      usuario: { permisos: ["preventivo.ejecutar"], externa: false },
    } as never;
    expect(() =>
      controlador.preview(peticion, archivo, {
        esquemaId: ESQUEMA,
        reemplazarEsquema: "true",
      }),
    ).toThrow();
    expect(servicio.previsualizarExcel).not.toHaveBeenCalled();
  });

  it("el técnico previsualiza sin reemplazar el esquema", () => {
    const servicio = { previsualizarExcel: jest.fn() };
    const controlador = new InventarioController(servicio as never);
    const peticion = {
      usuario: { permisos: ["preventivo.ejecutar"], externa: false },
    } as never;
    controlador.preview(peticion, { buffer: Buffer.from("x") } as never, {
      esquemaId: ESQUEMA,
    });
    expect(servicio.previsualizarExcel).toHaveBeenCalledTimes(1);
  });

  it("el administrador sí puede reemplazar el esquema", () => {
    const servicio = { previsualizarExcel: jest.fn() };
    const controlador = new InventarioController(servicio as never);
    const peticion = {
      usuario: { permisos: ["catalogos.editar"], externa: false },
    } as never;
    controlador.preview(peticion, { buffer: Buffer.from("x") } as never, {
      esquemaId: ESQUEMA,
      reemplazarEsquema: true,
    });
    expect(servicio.previsualizarExcel).toHaveBeenCalledWith(
      expect.anything(),
      ESQUEMA,
      expect.objectContaining({ reemplazarEsquema: true }),
    );
  });

  it("confirmar: el técnico no guarda el mapeo; el administrador sí", () => {
    const servicio = { confirmarImportacion: jest.fn() };
    const controlador = new InventarioController(servicio as never);
    const cuerpo = {
      esquemaId: ESQUEMA,
      mapeo: {},
      filas: [],
      guardarMapeo: true,
    } as never;
    controlador.confirmar(
      {
        usuario: { permisos: ["preventivo.ejecutar"], externa: false },
      } as never,
      cuerpo,
    );
    controlador.confirmar(
      { usuario: { permisos: ["catalogos.editar"], externa: false } } as never,
      cuerpo,
    );
    expect(servicio.confirmarImportacion).toHaveBeenNthCalledWith(
      1,
      cuerpo,
      undefined,
      false,
    );
    expect(servicio.confirmarImportacion).toHaveBeenNthCalledWith(
      2,
      cuerpo,
      undefined,
      true,
    );
  });

  it("una empresa externa solo importa a su empresa", () => {
    const servicio = { confirmarImportacion: jest.fn() };
    const controlador = new InventarioController(servicio as never);
    const cuerpo = { esquemaId: ESQUEMA, mapeo: {}, filas: [] } as never;
    controlador.confirmar(
      {
        usuario: {
          permisos: ["preventivo.ejecutar"],
          externa: true,
          sedeId: MIA,
        },
      } as never,
      cuerpo,
    );
    expect(servicio.confirmarImportacion).toHaveBeenCalledWith(
      cuerpo,
      MIA,
      false,
    );
  });

  it("confirmar en el esquema de otra empresa externa se rechaza", async () => {
    const prisma = {
      inventarioEsquema: {
        findFirst: jest.fn(async () => null),
        update: jest.fn(),
      },
    };
    const servicio = new InventarioService(prisma as never);
    await expect(
      servicio.confirmarImportacion(
        { esquemaId: ESQUEMA, mapeo: {}, filas: [] } as never,
        MIA,
        false,
      ),
    ).rejects.toBeDefined();
    expect(prisma.inventarioEsquema.update).not.toHaveBeenCalled();
  });

  it("confirmar sin permiso de catálogos no guarda el mapeo", async () => {
    const prisma = {
      inventarioEsquema: {
        findFirst: jest.fn(async () => ({
          id: ESQUEMA,
          campos: [],
          empresaId: "e",
        })),
        update: jest.fn(),
      },
    };
    const servicio = new InventarioService(prisma as never);
    await servicio.confirmarImportacion(
      { esquemaId: ESQUEMA, mapeo: {}, filas: [], guardarMapeo: true } as never,
      undefined,
      false,
    );
    expect(prisma.inventarioEsquema.update).not.toHaveBeenCalled();
  });
});
