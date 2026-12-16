import { elegirEmpresa, empresasDeAtencion, etiquetaEmpresa, sedesParaCrear } from './empresa-atencion';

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
