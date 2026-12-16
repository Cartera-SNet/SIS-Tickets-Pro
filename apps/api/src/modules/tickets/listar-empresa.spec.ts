import { TicketsService } from "./tickets.service";

const base = {
  id: "t",
  titulo: "x",
  estado: "NUEVO",
  responsableId: null,
  solicitanteId: "s",
  nivel: "N1",
  canalOrigen: "WEB",
  asisEstado: null,
  fechaObjetivoSolucion: null,
  categoria: null,
  responsable: null,
  solicitante: { nombre: "Ana" },
  actas: [],
};

async function listarCon(filas: unknown[]) {
  const prisma = { ticket: { findMany: jest.fn(async () => filas) } };
  const servicio = new TicketsService(
    prisma as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
  );
  const principal = {
    id: "a",
    rol: "ADMINISTRADOR",
    externa: false,
    sedeId: null,
    permisos: [],
  } as never;
  return servicio.listar(principal, 20);
}

describe("la bandeja de tickets dice de qué empresa es cada caso", () => {
  it("una empresa externa sale con su nombre y marcada como externa", async () => {
    const { items } = await listarCon([
      {
        ...base,
        numero: "MA-1",
        empresaCod: null,
        empresaNombre: null,
        sede: { nombre: "SALUD NET DE COLOMBIA SAS", esExterna: true },
      },
    ]);
    expect(items[0]).toMatchObject({
      empresa: "SALUD NET DE COLOMBIA SAS",
      empresaExterna: true,
    });
  });

  it("una empresa del grupo sale con la de Esculapio del caso", async () => {
    const { items } = await listarCon([
      {
        ...base,
        numero: "MA-2",
        empresaCod: "C30",
        empresaNombre: "Fundacion Campbell",
        sede: { nombre: "Sede", esExterna: false },
      },
    ]);
    expect(items[0]).toMatchObject({
      empresa: "C30 - Fundacion Campbell",
      empresaExterna: false,
    });
  });

  it("sin empresa de Esculapio usa la sede; sin nada, queda vacío", async () => {
    const { items } = await listarCon([
      {
        ...base,
        numero: "MA-3",
        empresaCod: null,
        empresaNombre: null,
        sede: { nombre: "Sede Central", esExterna: false },
      },
      {
        ...base,
        numero: "MA-4",
        empresaCod: null,
        empresaNombre: null,
        sede: null,
      },
    ]);
    expect(items[0].empresa).toBe("Sede Central");
    expect(items[1].empresa).toBeNull();
  });
});
