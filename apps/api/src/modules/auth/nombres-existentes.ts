import { normalizarNombre } from '@sis/shared';
import type { PrismaService } from '../../prisma/prisma.service';

/** Solo lo que se usa de la base: sirve el cliente real y uno de prueba. */
type Acceso = Pick<PrismaService, 'usuario'>;

/**
 * Deja todos los nombres ya guardados con la primera letra de cada nombre y apellido en mayúscula
 * y el resto en minúscula. Es repetible: solo toca a quien aún no está así. Devuelve cuántos cambió.
 */
export async function normalizarNombresExistentes(prisma: Acceso): Promise<number> {
  const personas = await prisma.usuario.findMany({
    select: { id: true, nombre: true, nombres: true, apellidos: true },
  });
  let cambiados = 0;
  for (const persona of personas) {
    const cambios: { nombre?: string; nombres?: string; apellidos?: string } = {};
    const nombre = normalizarNombre(persona.nombre);
    if (nombre !== persona.nombre) {
      cambios.nombre = nombre;
    }
    if (persona.nombres) {
      const nombres = normalizarNombre(persona.nombres);
      if (nombres !== persona.nombres) {
        cambios.nombres = nombres;
      }
    }
    if (persona.apellidos) {
      const apellidos = normalizarNombre(persona.apellidos);
      if (apellidos !== persona.apellidos) {
        cambios.apellidos = apellidos;
      }
    }
    if (cambios.nombre || cambios.nombres || cambios.apellidos) {
      await prisma.usuario.update({ where: { id: persona.id }, data: cambios });
      cambiados += 1;
    }
  }
  return cambiados;
}
