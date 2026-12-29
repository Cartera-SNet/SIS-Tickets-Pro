import { alcanceDeAdministrador, estaEnAlcance, sedeDeAlcance } from './alcance-empresa';
import { deActa, deArea, deEquipo, dePersona, deSede, deTicket } from './ambito';

const CCM = { servidor: 'Campbell', cod: 'CCM' };
const C30 = { servidor: 'Campbell', cod: 'C30' };
const CATALOGO = [CCM, C30, { servidor: 'Baru', cod: 'CM' }];
const admin = { rol: 'ADMINISTRADOR' };

describe('sedes que maneja un administrador', () => {
  it('el super administrador y los demás roles no tienen este límite', () => {
    expect(alcanceDeAdministrador({ ...admin, superAdmin: true }, CCM, CATALOGO)).toBeNull();
    expect(alcanceDeAdministrador({ rol: 'TECNICO' }, CCM, CATALOGO)).toBeNull();
    expect(alcanceDeAdministrador({ ...admin, externa: true }, null, CATALOGO)).toBeNull();
  });

  it('con empresas asignadas, solo esas aunque haya entrado con otra', () => {
    const persona = { ...admin, empresasAsignadas: [{ servidor: 'Campbell', empresaCod: 'CCM' }] };
    expect(alcanceDeAdministrador(persona, C30, CATALOGO)).toEqual([CCM]);
  });

  it('solo con servidor, todas las de ese servidor', () => {
    expect(
      alcanceDeAdministrador({ ...admin, servidoresAsignados: [{ servidor: 'Campbell' }] }, null, CATALOGO),
    ).toEqual([CCM, C30]);
  });

  it('sin nada asignado, la empresa con la que entró; nunca todas', () => {
    expect(alcanceDeAdministrador(admin, CCM, CATALOGO)).toEqual([CCM]);
    expect(alcanceDeAdministrador(admin, null, CATALOGO)).toEqual([]);
  });

  it('un código igual en otro servidor no es la misma sede', () => {
    expect(estaEnAlcance([{ servidor: 'Baru', cod: 'CM' }], { servidor: 'Campbell', cod: 'CM' })).toBe(false);
    expect(estaEnAlcance([], CCM)).toBe(false);
  });
});

describe('filtros por sede', () => {
  const deCcm = sedeDeAlcance({ alcance: [CCM] });

  it('ticket, equipo y acta se limitan por servidor y código', () => {
    const codigo = { OR: [{ empresaServidor: 'Campbell', empresaCod: 'CCM' }] };
    expect(deTicket(deCcm)).toEqual({ AND: [codigo] });
    expect(deEquipo(deCcm)).toEqual({ AND: [codigo] });
    expect(deActa(deCcm)).toEqual({ OR: [{ ticket: { AND: [codigo] } }, { orden: { equipo: { AND: [codigo] } } }] });
  });

  it('elegir una empresa no amplía las sedes que maneja', () => {
    const sedeId = '11111111-1111-4111-8111-111111111111';
    expect(sedeDeAlcance({ alcance: [CCM] }, sedeId)).toEqual({ empresas: [CCM], sedeId });
  });

  it('sin sedes no pasa nada', () => {
    const vacio = sedeDeAlcance({ alcance: [] });
    for (const filtro of [deTicket(vacio), deEquipo(vacio), deActa(vacio), deSede(vacio), deArea(vacio), dePersona([])]) {
      // Un OR vacío se ignora y devolvería todo: siempre debe llevar algo que no exista.
      expect(JSON.stringify(filtro)).not.toContain('"OR":[]');
      expect(JSON.stringify(filtro)).toContain('(ninguna)');
    }
  });

  it('el super administrador no lleva filtro', () => {
    expect(deTicket(sedeDeAlcance({ alcance: null }))).toEqual({});
  });

  it('las áreas comunes sirven en todas las sedes de la empresa y las propias, solo en la suya', () => {
    const [filtro] = deArea(deCcm).AND as { OR: unknown[] }[];
    expect(filtro!.OR[0]).toEqual({ empresaServidor: 'Campbell', empresaCod: 'CCM' });
    expect(filtro!.OR[1]).toMatchObject({ empresaCod: null });
  });

  it('las personas externas no salen entre la gente de una sede', () => {
    expect(dePersona([CCM])).toMatchObject({ externa: false });
  });
});
