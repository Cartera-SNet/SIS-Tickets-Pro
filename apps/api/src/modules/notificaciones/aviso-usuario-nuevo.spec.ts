import { AvisoUsuarioNuevo } from './aviso-usuario-nuevo';

describe('aviso de usuario nuevo', () => {
  it('el grupo va a «Usuarios» y el administrador de la empresa de la persona va a «Mi empresa»', async () => {
    const enviados: { usuarios: string[]; enlace?: string }[] = [];
    const auth: { alCrearUsuario?: (u: unknown) => void } = {};
    const avisos = {
      idsAdministradores: async () => ['grupo1'],
      idsAdministradoresDeEmpresa: async (sedeId: string) => (sedeId === 's1' ? ['ext1'] : []),
      avisar: async (datos: { usuarios: string[]; enlace?: string }) => void enviados.push(datos),
    };
    const prisma = { sede: { findUnique: async () => ({ nombre: 'EMPRESA UNO' }) } };
    new AvisoUsuarioNuevo(auth as never, avisos as never, prisma as never).onModuleInit();
    auth.alCrearUsuario!({ id: 'u1', nombre: 'Ana Pérez', usuarioEsculapio: null, sedeId: 's1' });
    await new Promise((resolver) => setTimeout(resolver, 20));
    expect(enviados).toEqual([
      expect.objectContaining({ usuarios: ['grupo1'], enlace: '/configuracion/usuarios' }),
      expect.objectContaining({ usuarios: ['ext1'], enlace: '/mi-empresa' }),
    ]);
  });
});
