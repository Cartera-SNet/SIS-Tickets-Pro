import { AuthService } from './auth.service';

type Sede = { id: string; nombre: string; codigoEsculapio: string | null; esExterna: boolean };

function armar(enlaces: Record<string, string | null> = {}) {
  const sedes: Sede[] = [
    { id: 'baru', nombre: 'Inversiones Medicas Baru S.A.S.', codigoEsculapio: 'CM', esExterna: false },
    { id: 'reina', nombre: 'Fundación Maria Reina', codigoEsculapio: 'CM', esExterna: false },
    { id: 'valle', nombre: 'Inversiones Médicas Valle Salud S.A.S', codigoEsculapio: 'CVS', esExterna: false },
    { id: 'norte', nombre: 'Sede Norte', codigoEsculapio: '01', esExterna: false },
  ];
  const clave = (donde: { servidor_cod: { servidor: string; cod: string } }) =>
    `${donde.servidor_cod.servidor}|${donde.servidor_cod.cod}`;
  const prisma = {
    sede: {
      findMany: async () => sedes,
      create: async ({ data }: { data: { nombre: string; codigoEsculapio: string } }) => {
        sedes.push({ id: 'nueva', esExterna: false, ...data });
        return { id: 'nueva' };
      },
    },
    catalogoEmpresaEsculapio: {
      findUnique: async ({ where }: { where: never }) =>
        clave(where) in enlaces ? { sedeId: enlaces[clave(where)] } : null,
      update: async ({ where, data }: { where: never; data: { sedeId: string } }) => {
        enlaces[clave(where)] = data.sedeId;
      },
    },
  };
  const servicio = new AuthService(prisma as never, {} as never, {} as never, {} as never, {} as never);
  const entrar = (servidor: string, cod: string, nombre: string, sedeComercial?: string) =>
    (
      servicio as unknown as { sedeDelIngreso: (e: Record<string, unknown>) => Promise<{ id: string }> }
    ).sedeDelIngreso({ servidor, cod, nombre, sedeComercial });
  return { entrar, sedes, enlaces };
}

describe('empresa con la que queda una persona al ingresar', () => {
  it('con el mismo código «CM», cada servidor lleva a su propia empresa', async () => {
    const { entrar } = armar();
    expect((await entrar('Baru', 'CM', 'Inversiones Medicas Baru S.A.S.')).id).toBe('baru');
    expect((await entrar('Maria Reina SNet', 'CM', 'Fundación Maria Reina')).id).toBe('reina');
    expect((await entrar('Valle Salud', 'CM', 'Inversiones Médicas Valle Salud S.A.S')).id).toBe('valle');
  });

  it('una empresa que no existe se crea; no se mete en otra que comparte el código', async () => {
    const { entrar, sedes, enlaces } = armar({ 'Otro|CM': null });
    expect((await entrar('Otro', 'CM', 'Clinica Nueva')).id).toBe('nueva');
    expect(sedes).toHaveLength(5);
    expect(enlaces['Otro|CM']).toBe('nueva');
  });

  it('el enlace guardado manda aunque Esculapio cambie el nombre', async () => {
    const { entrar } = armar({ 'Maria Reina SNet|CM': 'reina' });
    expect((await entrar('Maria Reina SNet', 'CM', 'Maria Reina IPS')).id).toBe('reina');
  });

  it('si no coincide el nombre, sirve la sede comercial', async () => {
    const { entrar } = armar();
    expect((await entrar('Servidor de prueba', '01', 'Clínica Ejemplo', 'Sede Norte')).id).toBe('norte');
  });
});
