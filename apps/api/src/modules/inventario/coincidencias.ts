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

/** Busca la sede por identificador, nombre, código o «C30 - Nombre». */
export function buscarSede<T extends SedeTexto>(sedes: T[], valor: string): T | undefined {
  const buscado = normalizar(valor);
  if (!buscado) return undefined;
  const claves = (sede: T) =>
    [
      sede.id,
      sede.nombre,
      sede.codigo,
      sede.codigoEsculapio,
      sede.codigoEsculapio ? `${sede.codigoEsculapio} - ${sede.nombre}` : null,
      sede.codigo ? `${sede.codigo} - ${sede.nombre}` : null,
    ]
      .filter(Boolean)
      .map(normalizar);
  return sedes.find((sede) => claves(sede).includes(buscado));
}

export function buscarPorNombre<T extends { id: string; nombre: string }>(filas: T[], valor: string): T | undefined {
  const buscado = normalizar(valor);
  if (!buscado) return undefined;
  return filas.find((fila) => fila.id === valor.trim() || normalizar(fila.nombre) === buscado);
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
