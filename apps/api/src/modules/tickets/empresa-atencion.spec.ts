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

describe('el mismo código en varios servidores («CM»)', () => {
  const sedes = [
    { id: 'baru', nombre: 'Inversiones Medicas Baru S.A.S.', codigoEsculapio: 'CM' },
    { id: 'campbell', nombre: 'Fundacion Campbell', codigoEsculapio: 'C30' },
    { id: 'reina', nombre: 'Fundación Maria Reina', codigoEsculapio: 'CM' },
    { id: 'valle', nombre: 'Inversiones Médicas Valle Salud S.A.S', codigoEsculapio: 'CVS' },
    { id: 'sabana', nombre: 'TECNOLOGIA DIAGNOSTICA DE LA SABANA SAS.', codigoEsculapio: 'TDSA' },
    { id: 'manual', nombre: 'Bodega', codigoEsculapio: null },
  ];
  const fila = (servidor: string, cod: string, nombre: string, sedeId: string | null, oficial = true, sede = '') => ({
    servidor,
    cod,
    nombre,
    sede: sede || null,
    sedeId,
    oficial,
  });
  const catalogo = [
    fila('Baru', 'CM', 'Inversiones Medicas Baru S.A.S.', 'baru'),
    fila('Campbell', 'C30', 'Fundacion Campbell', 'campbell'),
    fila('Campbell', 'CCM', 'Fundacion Campbell', 'campbell', true, 'MALAMBO'),
    fila('Campbell', 'CM', 'Fundación Campbell', 'campbell', false),
    fila('Campbell', 'SANI', 'SANITHELP S.A.S.', null, false),
    fila('Maria Reina SNet', 'CM', 'Fundación Maria Reina', 'reina'),
    fila('Maria Reina SNet', 'TDSA', 'TECNOLOGIA DIAGNOSTICA DE LA SABANA SAS.', 'sabana', false),
    fila('Valle Salud', 'CM', 'Inversiones Médicas Valle Salud S.A.S', 'valle'),
  ];
  const ccm = { servidor: 'Campbell', cod: 'CCM', nombre: 'Fundacion Campbell' };

  it('cada «CM» cae en su propia empresa y nunca en la de otro servidor', () => {
    expect(sedeDeEmpresa({ cod: 'CM', nombre: 'Fundación Maria Reina' }, sedes)).toBe('reina');
    expect(sedeDeEmpresa({ cod: 'CM', nombre: 'Fundación Campbell' }, sedes)).toBe('campbell');
    expect(sedeDeEmpresa({ cod: 'CM', nombre: 'Otra que no existe' }, sedes)).toBeNull();
    // Sin nombre, un código repetido no se adivina.
    expect(sedeDeEmpresa({ cod: 'CM', nombre: 'CM' }, sedes)).toBeNull();
    expect(sedeDeEmpresa({ cod: 'C30', nombre: '' }, sedes)).toBe('campbell');
  });

  it('el administrador ve exactamente la lista oficial, con su sede, más las empresas que no son de Esculapio', () => {
    const lista = empresasParaCrear({ rol: 'ADMINISTRADOR', sedeId: 'campbell' }, sedes, [], ccm, [ccm], catalogo);
    expect(lista.map((e) => [e.servidor, e.cod, e.sedeId])).toEqual([
      ['Baru', 'CM', 'baru'],
      ['Campbell', 'C30', 'campbell'],
      ['Campbell', 'CCM', 'campbell'],
      ['Maria Reina SNet', 'CM', 'reina'],
      ['Valle Salud', 'CM', 'valle'],
      [null, null, 'manual'],
    ]);
    expect(lista.find((e) => e.porDefecto)).toMatchObject({ cod: 'CCM', sedeComercial: 'MALAMBO' });
  });

  it('al solicitante no le salen las que no están en la lista, pero siempre la de su sesión', () => {
    const suyas = [ccm, { ...ccm, cod: 'CM', nombre: 'Fundación Campbell' }, { ...ccm, cod: 'SANI', nombre: 'SANITHELP S.A.S.' }];
    const persona = { rol: 'SOLICITANTE', sedeId: 'campbell' };
    expect(empresasParaCrear(persona, sedes, [], ccm, suyas, catalogo).map((e) => e.cod)).toEqual(['CCM']);
    const conSani = empresasParaCrear(persona, sedes, [], suyas[2]!, suyas, catalogo);
    expect(conSani.map((e) => [e.cod, e.sedeId])).toEqual([
      ['SANI', 'campbell'],
      ['CCM', 'campbell'],
    ]);
  });

  it('con empresas asignadas solo salen esas, aunque la sesión sea anterior a la asignación', () => {
    const c30 = { servidor: 'Campbell', cod: 'C30', nombre: 'Fundacion Campbell' };
    const persona = {
      rol: 'SOLICITANTE',
      sedeId: 'campbell',
      servidoresAsignados: [{ servidor: 'Campbell' }],
      empresasAsignadas: [{ servidor: 'Campbell', empresaCod: 'CCM' }],
    };
    const lista = empresasParaCrear(persona, sedes, empresasDeAtencion(persona, catalogo), c30, [c30, ccm], catalogo);
    expect(lista.map((e) => e.cod)).toEqual(['CCM']);
    // Como solo tiene una, no se le pregunta y el ticket queda en esa, no en la de la sesión.
    expect(empresaDelTicket(lista, undefined, c30)?.cod).toBe('CCM');
  });

  it('con un servidor asignado salen solo las empresas de ese servidor', () => {
    const persona = { rol: 'TECNICO', sedeId: 'campbell', servidoresAsignados: [{ servidor: 'Baru' }] };
    const lista = empresasParaCrear(persona, sedes, empresasDeAtencion(persona, catalogo), ccm, [ccm], catalogo);
    expect(lista.map((e) => `${e.servidor}:${e.cod}`)).toEqual(['Baru:CM']);
  });

  it('una sede de prueba o fuera de la lista no sale a nadie', () => {
    const conNorte = [...sedes, { id: 'norte', nombre: 'Sede Norte', codigoEsculapio: '01' }];
    for (const rol of ['ADMINISTRADOR', 'TECNICO', 'SOLICITANTE']) {
      for (const sesion of [ccm, null]) {
        const lista = empresasParaCrear({ rol, sedeId: 'campbell' }, conNorte, [], sesion, [], catalogo);
        expect(lista.some((e) => e.sedeId === 'norte')).toBe(false);
      }
    }
  });

  it('al asignar, la empresa del ticket se busca con su servidor', () => {
    const delTecnico = [
      { servidor: 'Baru', cod: 'CM', nombre: 'Inversiones Medicas Baru S.A.S.' },
      { servidor: 'Baru', cod: 'CMBR', nombre: 'Centro Medico Baru' },
    ];
    expect(elegirEmpresa(delTecnico, undefined, 'CM', 'Baru')).toEqual({ ok: true, empresa: delTecnico[0] });
    expect(elegirEmpresa(delTecnico, undefined, 'CM', 'Valle Salud')).toMatchObject({ ok: false });
  });
});
