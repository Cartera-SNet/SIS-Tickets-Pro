import type { Prisma } from '@prisma/client';

export function normalizar(texto?: string | null): string {
  return (texto ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

type SedeTexto = { id: string; nombre: string; codigo?: string | null; codigoEsculapio?: string | null };

/** Busca la sede por identificador, nombre, código o «C30 - Nombre». Un código que tienen dos sedes no se adivina. */
export function buscarSede<T extends SedeTexto>(sedes: T[], valor: string): T | undefined {
  const buscado = normalizar(valor);
  if (!buscado) return undefined;
  const claves = (sede: T) =>
    [
      sede.id,
      sede.nombre,
      sede.codigoEsculapio ? `${sede.codigoEsculapio} - ${sede.nombre}` : null,
      sede.codigo ? `${sede.codigo} - ${sede.nombre}` : null,
    ]
      .filter(Boolean)
      .map(normalizar);
  const exacta = sedes.find((sede) => claves(sede).includes(buscado));
  if (exacta) return exacta;
  const porCodigo = sedes.filter((sede) =>
    [sede.codigo, sede.codigoEsculapio].some((codigo) => codigo && normalizar(codigo) === buscado),
  );
  return porCodigo.length === 1 ? porCodigo[0] : undefined;
}

export function buscarPorNombre<T extends { id: string; nombre: string }>(filas: T[], valor: string): T | undefined {
  const buscado = normalizar(valor);
  if (!buscado) return undefined;
  return filas.find((fila) => fila.id === valor.trim() || normalizar(fila.nombre) === buscado);
}

/** Sede de Esculapio (servidor + código) de una empresa del sistema. */
export type CodigoSede = { servidor: string; cod: string; nombre: string; sede: string | null; sedeId: string | null };

/** Reconoce «CCM», «CCM - Fundacion Campbell» o «Malambo». Si hay dos posibles no se adivina. */
export function buscarCodigo<T extends CodigoSede>(codigos: T[], valor: string): T | undefined {
  const buscado = normalizar(valor);
  if (!buscado) return undefined;
  const conNombre = codigos.filter((fila) => {
    const base = normalizar(`${fila.cod} - ${fila.nombre}`);
    return buscado === base || buscado === normalizar(`${base} (${fila.sede ?? ''})`);
  });
  if (conNombre.length === 1) return conNombre[0];
  const halladas = codigos.filter((fila) => [fila.cod, fila.sede].some((dato) => normalizar(dato) === buscado));
  return halladas.length === 1 ? halladas[0] : undefined;
}

/** Cómo se muestra la sede de un equipo: «CCM - Fundacion Campbell» o solo el nombre. */
export function nombreDeSede(equipo: { empresaCod?: string | null; sede?: { nombre: string } | null }): string {
  const nombre = equipo.sede?.nombre ?? '';
  return equipo.empresaCod ? `${equipo.empresaCod} - ${nombre}` : nombre;
}

type Persona = {
  id: string;
  nombre: string;
  correoGoogle?: string | null;
  correoNotificaciones?: string | null;
  usuarioEsculapio?: string | null;
  usuarioLocal?: string | null;
};

/** Responsable escrito en el Excel: nombre, correo o usuario. Si hay dos iguales no se adivina. */
export function buscarPersona<T extends Persona>(personas: T[], valor: string): T | undefined {
  const buscado = normalizar(valor);
  if (!buscado) return undefined;
  const halladas = personas.filter((persona) =>
    [persona.nombre, persona.correoGoogle, persona.correoNotificaciones, persona.usuarioEsculapio, persona.usuarioLocal]
      .filter(Boolean)
      .some((dato) => normalizar(dato) === buscado),
  );
  return halladas.length === 1 ? halladas[0] : undefined;
}

export function esCampoResponsable(campo: { clave: string; etiqueta: string }): boolean {
  return /^(responsable|responsable_del_equipo|responsable_equipo|jefe_de_area|jefe_area|custodio)$/.test(
    normalizar(campo.etiqueta).replace(/[^a-z0-9]+/g, '_'),
  ) || /^(responsable|custodio)$/.test(campo.clave);
}

/** Quién puede responder por un equipo: personas de esa empresa externa, o del grupo en sedes del grupo. */
export function dondeResponsables(sede: { id: string; esExterna: boolean }): Prisma.UsuarioWhereInput {
  return {
    activo: true,
    deletedAt: null,
    estadoAprobacion: 'APROBADO',
    ...(sede.esExterna ? { externa: true, sedeId: sede.id } : { externa: false }),
  };
}
