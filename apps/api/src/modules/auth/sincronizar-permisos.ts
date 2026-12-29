import { PERMISOS_POR_ROL, type Rol } from '@sis/shared';

type PrismaPermisos = {
  rolPermiso: {
    createMany: (args: {
      data: { rol: Rol; permiso: string }[];
      skipDuplicates: boolean;
    }) => Promise<{ count: number }>;
  };
};

/**
 * Los permisos de cada rol viven en la base (tabla roles_permisos), pero solo se cargaban con la base vacía.
 * Así, un permiso nuevo del código (por ejemplo «tickets.cancelar») no le llegaba a un sistema ya en uso y la
 * pantalla no mostraba el botón. Al arrancar se agregan los que falten. Nunca se quita ninguno.
 * Devuelve cuántos permisos se agregaron.
 */
export async function sincronizarPermisos(prisma: PrismaPermisos): Promise<number> {
  const data: { rol: Rol; permiso: string }[] = [];
  for (const rol of Object.keys(PERMISOS_POR_ROL) as Rol[]) {
    for (const permiso of PERMISOS_POR_ROL[rol]) {
      data.push({ rol, permiso });
    }
  }
  const resultado = await prisma.rolPermiso.createMany({ data, skipDuplicates: true });
  return resultado.count;
}
