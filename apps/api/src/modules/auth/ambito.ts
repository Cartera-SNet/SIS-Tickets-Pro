import type { Prisma } from '@prisma/client';
import { paraFiltro, type Ambito, type EmpresaCod } from './alcance-empresa';

/*
 * Filtros de cada tabla para un ámbito (ver `alcance-empresa.ts`). Van dentro de AND para que un «OR» de la búsqueda no
 * les quite el límite. Una lista de sedes vacía no deja pasar nada (ver `paraFiltro`).
 */

const porCodigo = (empresas: EmpresaCod[]) =>
  paraFiltro(empresas).map((empresa) => ({ empresaServidor: empresa.servidor, empresaCod: empresa.cod }));

export function deTicket(ambito?: Ambito | null): Prisma.TicketWhereInput {
  if (!ambito) return {};
  if (typeof ambito === 'string') return { sedeId: ambito };
  return { AND: [{ OR: porCodigo(ambito.empresas) }, ...(ambito.sedeId ? [{ sedeId: ambito.sedeId }] : [])] };
}

export function deEquipo(ambito?: Ambito | null): Prisma.EquipoWhereInput {
  if (!ambito) return {};
  if (typeof ambito === 'string') return { sedeId: ambito };
  return { AND: [{ OR: porCodigo(ambito.empresas) }, ...(ambito.sedeId ? [{ sedeId: ambito.sedeId }] : [])] };
}

export function deOrden(ambito?: Ambito | null): Prisma.OrdenPreventivaWhereInput {
  return ambito ? { equipo: deEquipo(ambito) } : {};
}

export function deActa(ambito?: Ambito | null): Prisma.ActaWhereInput {
  return ambito ? { OR: [{ ticket: deTicket(ambito) }, { orden: deOrden(ambito) }] } : {};
}

/** Empresas del sistema (sedes) que toca el ámbito. */
export function deSede(ambito?: Ambito | null): Prisma.SedeWhereInput {
  if (!ambito) return {};
  if (typeof ambito === 'string') return { id: ambito };
  return {
    ...(ambito.sedeId ? { id: ambito.sedeId } : {}),
    empresasEsculapio: { some: { OR: paraFiltro(ambito.empresas) } },
  };
}

/** Áreas que se pueden usar: las propias de sus sedes y las comunes de la empresa. */
export function deArea(ambito?: Ambito | null): Prisma.AreaWhereInput {
  if (!ambito) return {};
  if (typeof ambito === 'string') return { sedeId: ambito };
  return {
    AND: [{ OR: [...porCodigo(ambito.empresas), { empresaCod: null, OR: [{ sedeId: null }, { sede: deSede(ambito) }] }] }],
  };
}

/**
 * Personas del grupo que trabajan en esas sedes:
 * - con empresas asignadas: si alguna es de la lista;
 * - solo con servidores: si es uno de los de la lista;
 * - sin nada asignado: si ha entrado con alguna.
 */
export function dePersona(empresas: EmpresaCod[]): Prisma.UsuarioWhereInput {
  const servidores = [...new Set(empresas.map((empresa) => empresa.servidor))];
  return {
    externa: false,
    AND: [
      {
        OR: [
          { empresasAsignadas: { some: { OR: paraFiltro(empresas).map((e) => ({ servidor: e.servidor, empresaCod: e.cod })) } } },
          { empresasAsignadas: { none: {} }, servidoresAsignados: { some: { servidor: { in: servidores } } } },
          {
            empresasAsignadas: { none: {} },
            servidoresAsignados: { none: {} },
            empresasIngreso: { some: { OR: paraFiltro(empresas) } },
          },
        ],
      },
    ],
  };
}
