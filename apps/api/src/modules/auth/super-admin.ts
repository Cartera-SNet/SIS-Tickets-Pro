import type { PrismaService } from '../../prisma/prisma.service';
import { registrar } from '../../common/log/registro';

/**
 * Usuarios de Esculapio que ven y manejan todas las empresas. Es una lista fija a propósito: nadie puede dar ni quitar
 * este nivel desde la pantalla. Para cambiarla se edita aquí y se publica.
 */
export const SUPER_ADMINISTRADORES: readonly string[] = ['victor.yepes', 'jogaza'];

export function esSuperAdministrador(usuarioEsculapio?: string | null): boolean {
  return SUPER_ADMINISTRADORES.includes(usuarioEsculapio?.trim().toLowerCase() ?? '');
}

/** Al arrancar, la base queda igual a la lista: se marca a los que están y se desmarca a los que ya no. */
export async function sincronizarSuperAdministradores(prisma: PrismaService): Promise<number> {
  const enLista = SUPER_ADMINISTRADORES.map((usuario) => ({
    usuarioEsculapio: { equals: usuario, mode: 'insensitive' as const },
  }));
  const marcados = await prisma.usuario.updateMany({
    where: { externa: false, OR: enLista, NOT: { superAdmin: true, rol: 'ADMINISTRADOR' } },
    data: { superAdmin: true, rol: 'ADMINISTRADOR' },
  });
  const quitados = await prisma.usuario.updateMany({
    where: { superAdmin: true, OR: [{ externa: true }, { usuarioEsculapio: null }, { NOT: { OR: enLista } }] },
    data: { superAdmin: false },
  });
  if (marcados.count + quitados.count > 0) {
    registrar('info', 'Lista de super administradores actualizada.', {
      evento: 'super_administradores',
      marcados: marcados.count,
      quitados: quitados.count,
    });
  }
  return marcados.count + quitados.count;
}
