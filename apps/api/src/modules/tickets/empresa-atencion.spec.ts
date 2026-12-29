import { dondeEmpresaCod } from '../auth/alcance-empresa';
import {
  elegirEmpresa,
  empresaDelTicket,
  empresasDeAtencion,
  empresasParaCrear,
  etiquetaEmpresa,
  sedeDeEmpresa,
  sedesParaCrear,
} from './empresa-atencion';

const CATALOGO = [
  { servidor: 'CAMPBELL', cod: 'C30', nombre: 'Fundacion Campbell' },
  { servidor: 'CAMPBELL', cod: 'C31', nombre: 'Clinica Norte' },
  { servidor: 'OTRO', cod: 'X1', nombre: 'Otra empresa' },
];

describe('empresas entre las que se elige al asignar', () => {
  it('usa las empresas asignadas a la persona, con su nombre', () => {
    const lista = empresasDeAtencion({ empresasAsignadas: [{ servidor: 'CAMPBELL', empresaCod: 'C30' }] }, CATALOGO);
    expect(lista).toEqual([{ servidor: 'CAMPBELL', cod: 'C30', nombre: 'Fundacion Campbell' }]);
  });

  it('si solo tiene servidor, son todas las empresas de ese servidor', () => {
    const lista = empresasDeAtencion({ servidoresAsignados: [{ servidor: 'CAMPBELL' }] }, CATALOGO);
    expect(lista.map((item) => item.cod)).toEqual(['C30', 'C31']);
  });

  it('sin nada asignado (todas) o siendo externa no hay nada que elegir', () => {
    expect(empresasDeAtencion({}, CATALOGO)).toEqual([]);
    expect(empresasDeAtencion({ externa: true, servidoresAsignados: [{ servidor: 'CAMPBELL' }] }, CATALOGO)).toEqual(
      [],
    );
  });
});

describe('empresa que queda en el ticket', () => {
  const dos = [
    { servidor: 'CAMPBELL', cod: 'C30', nombre: 'Fundacion Campbell' },
    { servidor: 'CAMPBELL', cod: 'C31', nombre: 'Clinica Norte' },
  ];

  it('sin opciones no guarda empresa', () => {
    expect(elegirEmpresa([], undefined, 'C30')).toEqual({ ok: true, empresa: null });
  });

  it('acepta la elegida si es del técnico y rechaza otra', () => {
    expect(elegirEmpresa(dos, { servidor: 'CAMPBELL', cod: 'C31' }, null)).toEqual({ ok: true, empresa: dos[1] });
    expect(elegirEmpresa(dos, { servidor: 'OTRO', cod: 'X1' }, null)).toMatchObject({ ok: false });
  });

  it('con una sola opción la usa sin preguntar', () => {
    expect(elegirEmpresa([dos[0]!], undefined, null)).toEqual({ ok: true, empresa: dos[0] });
  });

  it('con varias, usa la del ticket si el técnico la atiende; si no, pide elegir', () => {
    expect(elegirEmpresa(dos, undefined, 'C31')).toEqual({ ok: true, empresa: dos[1] });
    expect(elegirEmpresa(dos, undefined, 'Z9')).toMatchObject({
      ok: false,
      mensaje: 'Elige la empresa de este ticket.',
    });
  });

  it('la etiqueta junta código y nombre', () => {
    expect(etiquetaEmpresa(dos[0]!)).toBe('C30 - Fundacion Campbell');
    expect(etiquetaEmpresa({ cod: 'C30', nombre: 'C30' })).toBe('C30');
  });
});

describe('empresas para las que se puede abrir un ticket', () => {
  const sedes = [
    { id: 's1', codigoEsculapio: 'C30', esExterna: false },
    { id: 's2', codigoEsculapio: 'C31', esExterna: false },
    { id: 's3', codigoEsculapio: null, esExterna: true },
  ];

  it('una persona de empresa externa solo abre para la suya', () => {
    expect(sedesParaCrear({ rol: 'SOLICITANTE', externa: true, sedeId: 's3' }, sedes, [])).toEqual(['s3']);
  });

  it('administradores y técnicos del grupo ven todas las del grupo', () => {
    expect(sedesParaCrear({ rol: 'ADMINISTRADOR', sedeId: 's1' }, sedes, [])).toEqual(['s1', 's2']);
    expect(sedesParaCrear({ rol: 'TECNICO', sedeId: null }, sedes, [])).toEqual(['s1', 's2']);
  });

  it('un solicitante ve la suya y, si las tiene asignadas, las demás', () => {
    expect(sedesParaCrear({ rol: 'SOLICITANTE', sedeId: 's1' }, sedes, [])).toEqual(['s1']);
    expect(sedesParaCrear({ rol: 'SOLICITANTE', sedeId: 's1' }, sedes, ['C30', 'C31'])).toEqual(['s1', 's2']);
  });
});

describe('empresas de Esculapio con el mismo nombre (C30 y CCSO)', () => {
  const sedes = [
    { id: 's1', nombre: 'Fundacion Campbell', codigoEsculapio: 'C30' },
    { id: 's2', nombre: 'Clinica Norte', codigoEsculapio: 'C31' },
  ];
  const c30 = { servidor: 'Campbell', cod: 'C30', nombre: 'Fundacion Campbell' };
  const ccso = { servidor: 'Campbell', cod: 'CCSO', nombre: 'Fundacion Campbell' };

  it('las dos caen en la misma sede, pero son empresas distintas', () => {
    expect(sedeDeEmpresa(c30, sedes)).toBe('s1');
    expect(sedeDeEmpresa(ccso, sedes)).toBe('s1');
  });

  it('el técnico puede abrir tickets para C30 y para CCSO por separado', () => {
    const lista = empresasParaCrear({ rol: 'TECNICO', sedeId: 's1' }, sedes, [c30, ccso], {
      servidor: 'Campbell',
      cod: 'CCSO',
      nombre: 'Fundacion Campbell',
    });
    expect(lista.map((fila) => [fila.cod, fila.sedeId, fila.porDefecto])).toEqual([
      ['CCSO', 's1', true],
      ['C30', 's1', false],
    ]);
  });

  it('la persona externa no elige; el administrador del grupo elige entre sedes', () => {
    expect(empresasParaCrear({ rol: 'SOLICITANTE', externa: true, sedeId: 's3' }, sedes, [], null)).toEqual([]);
    const admin = empresasParaCrear({ rol: 'ADMINISTRADOR', sedeId: 's1' }, sedes, [], null);
    expect(admin.map((fila) => fila.sedeId)).toEqual(['s1', 's2']);
    expect(admin.every((fila) => fila.cod === null)).toBe(true);
  });

  it('el administrador elige empresas de Esculapio y el ticket guarda la elegida', () => {
    const catalogo = [
      c30,
      ccso,
      { servidor: 'Campbell', cod: 'C31', nombre: 'Clinica Norte' },
      { servidor: 'Otro', cod: 'C31', nombre: 'Otra empresa' },
      { servidor: 'Otro', cod: 'C30', nombre: 'Fundacion Campbell' },
    ];
    const admin = empresasParaCrear({ rol: 'ADMINISTRADOR', sedeId: 's1' }, sedes, [], ccso, [], catalogo);
    expect(admin.map((fila) => [fila.servidor, fila.cod, fila.sedeId, fila.porDefecto])).toEqual([
      ['Campbell', 'C30', 's1', false],
      ['Campbell', 'CCSO', 's1', true],
      ['Campbell', 'C31', 's2', false],
    ]);
    expect(empresaDelTicket(admin, { servidor: 'Campbell', cod: 'C31' }, ccso)?.cod).toBe('C31');
    expect(empresaDelTicket(admin, { sedeId: 's2' }, ccso)?.cod).toBe('C31');
  });

  it('si se elige otra sede sin empresa conocida, no queda la empresa de la sesión', () => {
    const admin = empresasParaCrear({ rol: 'ADMINISTRADOR', sedeId: 's1' }, sedes, [], c30);
    expect(empresaDelTicket(admin, { sedeId: 's2' }, c30)).toEqual({ servidor: null, cod: 'C31', nombre: 'Clinica Norte' });
    const sinCodigo = empresasParaCrear({ rol: 'ADMINISTRADOR', sedeId: 's1' }, [{ id: 's9', nombre: 'Nueva' }], [], c30);
    expect(empresaDelTicket(sinCodigo, { sedeId: 's9' }, c30)).toBeNull();
  });

  it('al crear queda la empresa elegida si es válida, o la de la sesión', () => {
    const permitidas = empresasParaCrear({ rol: 'TECNICO', sedeId: 's1' }, sedes, [c30, ccso], null);
    expect(empresaDelTicket(permitidas, { servidor: 'Campbell', cod: 'CCSO' }, null)?.cod).toBe('CCSO');
    expect(empresaDelTicket(permitidas, { servidor: 'Campbell', cod: 'OTRA' }, null)).toBeNull();
    expect(empresaDelTicket(permitidas, undefined, ccso)?.cod).toBe('CCSO');
  });

  it('el filtro por empresa deja ver también los tickets viejos sin empresa', () => {
    expect(dondeEmpresaCod('CCSO')).toEqual({ OR: [{ empresaCod: 'CCSO' }, { empresaCod: null }] });
    expect(dondeEmpresaCod('')).toBeUndefined();
    expect(dondeEmpresaCod("x'; drop")).toBeUndefined();
  });

  it('el solicitante elige entre las empresas que tiene en su servidor, sin repetir la de la sesión', () => {
    const otras = [
      { servidor: 'Campbell', cod: 'C30', nombre: 'Fundacion Campbell' },
      { servidor: 'Campbell', cod: 'CCSO', nombre: 'Fundacion Campbell' },
      { servidor: 'Campbell', cod: 'C31', nombre: 'Clinica Norte' },
    ];
    const lista = empresasParaCrear({ rol: 'SOLICITANTE', sedeId: 's1' }, sedes, [], otras[0]!, otras);
    expect(lista.map((fila) => [fila.cod, fila.sedeId, fila.porDefecto])).toEqual([
      ['C30', 's1', true],
      ['CCSO', 's1', false],
      ['C31', 's2', false],
    ]);
  });
});
