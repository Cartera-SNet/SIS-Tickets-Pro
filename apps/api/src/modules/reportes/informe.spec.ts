import ExcelJS from 'exceljs';
import {
  type SolicitudEntrada,
  aHoraColombia,
  conclusiones,
  enriquecer,
  porDiaSemana,
  porMes,
  ranking,
  resumenGeneral,
} from './informe-datos';
import { construirInformeExcel } from './informe-excel';
import { rangoDeFechas } from './informe-fechas';

const ahora = new Date('2026-12-11T20:00:00Z');
const h = (horas: number, base = new Date('2026-12-01T15:00:00Z')) => new Date(base.getTime() + horas * 3600e3);

function entrada(extra: Partial<SolicitudEntrada> = {}): SolicitudEntrada {
  return {
    numero: 'MA-0001',
    tipo: 'CORRECTIVO',
    canal: 'WEB',
    titulo: 'No imprime',
    descripcion: 'La impresora no responde',
    categoria: 'Impresoras',
    subcategoria: 'No imprime',
    prioridad: 'Media',
    nivel: 'N1',
    estado: 'CERRADO',
    solicitante: 'Ana Gómez',
    area: 'Facturación',
    sede: 'Sede norte',
    ubicacion: null,
    equipoId: null,
    equipo: null,
    serial: null,
    responsable: 'Luis Pérez',
    fechaCreacion: new Date('2026-12-01T15:00:00Z'),
    fechaObjetivoSolucion: h(8),
    fechaResolucion: h(5),
    fechaCierre: h(6),
    calificacion: 5,
    solucion: 'Se cambió el cable',
    escalamientos: 0,
    ...extra,
  };
}

describe('cuentas del informe', () => {
  it('resuelta a tiempo cumple el plazo y cuenta las horas', () => {
    const s = enriquecer(entrada(), ahora);
    expect(s.situacion).toBe('Cerrada');
    expect(s.cumplioAns).toBe(true);
    expect(s.horasSolucion).toBe(5);
  });

  it('resuelta tarde no cumple; abierta con plazo pasado queda vencida', () => {
    expect(enriquecer(entrada({ fechaResolucion: h(10), fechaCierre: null, estado: 'RESUELTO' }), ahora)).toMatchObject(
      { situacion: 'Resuelta', cumplioAns: false },
    );
    const vencida = enriquecer(entrada({ estado: 'EN_PROCESO', fechaResolucion: null, fechaCierre: null }), ahora);
    expect(vencida).toMatchObject({ situacion: 'Vencida', cumplioAns: false, horasSolucion: null });
  });

  it('abierta dentro del plazo no se califica; descartada no cuenta para el plazo', () => {
    const aTiempo = enriquecer(
      entrada({ estado: 'ASIGNADO', fechaResolucion: null, fechaCierre: null, fechaObjetivoSolucion: h(500) }),
      ahora,
    );
    expect(aTiempo).toMatchObject({ situacion: 'Abierta', cumplioAns: null });
    expect(
      enriquecer(entrada({ estado: 'DESCARTADO', fechaResolucion: null, fechaCierre: null }), ahora).cumplioAns,
    ).toBeNull();
  });

  it('un caso reabierto vuelve a estar pendiente aunque tenga fechas de la primera solución', () => {
    expect(enriquecer(entrada({ estado: 'REABIERTO' }), ahora).situacion).not.toMatch(/Cerrada|Resuelta/);
    expect(enriquecer(entrada({ estado: 'EN_PROCESO' }), ahora).situacion).not.toMatch(/Cerrada|Resuelta/);
  });

  it('la hora de Colombia cambia el día cuando es de madrugada en UTC', () => {
    const s = enriquecer(entrada({ fechaCreacion: new Date('2026-12-02T03:00:00Z') }), ahora);
    expect(s.mes).toBe(12);
    expect(aHoraColombia(new Date('2026-01-01T03:00:00Z')).getUTCFullYear()).toBe(2025);
  });

  it('ordena lo más pedido primero y calcula porcentajes', () => {
    const lista = [
      enriquecer(entrada({ categoria: 'Red' }), ahora),
      enriquecer(entrada({ categoria: 'Impresoras' }), ahora),
      enriquecer(entrada({ categoria: 'Impresoras' }), ahora),
      enriquecer(entrada({ categoria: null }), ahora),
    ];
    const filas = ranking(lista, (s) => s.categoria ?? 'Sin categoría');
    expect(filas[0]).toMatchObject({ nombre: 'Impresoras', total: 2, porcentaje: 0.5 });
    expect(filas.map((f) => f.nombre)).toContain('Sin categoría');
  });

  it('los meses salen completos, aunque alguno no tenga solicitudes', () => {
    const lista = [
      enriquecer(entrada({ fechaCreacion: new Date('2026-10-10T15:00:00Z') }), ahora),
      enriquecer(entrada({ fechaCreacion: new Date('2026-12-10T15:00:00Z') }), ahora),
    ];
    expect(porMes(lista).map((m) => [m.etiqueta, m.total])).toEqual([
      ['octubre 2026', 1],
      ['noviembre 2026', 0],
      ['diciembre 2026', 1],
    ]);
    expect(porDiaSemana(lista)).toHaveLength(7);
  });

  it('el resumen y las frases no inventan nada sin datos', () => {
    expect(resumenGeneral([])).toMatchObject({ total: 0, cumplimientoAns: null, satisfaccion: null });
    expect(conclusiones([], { categorias: [], areas: [], equipos: [], sedes: [] }, [], [])).toEqual([
      'No hubo solicitudes en el periodo elegido.',
    ]);
  });
});

describe('fechas del informe', () => {
  it('toma el día completo en hora de Colombia', () => {
    const { desde, hasta } = rangoDeFechas('2026-12-01', '2026-12-31');
    expect(desde?.toISOString()).toBe('2026-12-01T05:00:00.000Z');
    expect(hasta?.toISOString()).toBe('2027-01-01T04:59:59.999Z');
  });

  it('sin fechas cubre todo y rechaza fechas mal escritas o al revés', () => {
    expect(rangoDeFechas()).toEqual({ desde: null, hasta: null });
    expect(() => rangoDeFechas('01/12/2026')).toThrow();
    expect(() => rangoDeFechas('2026-02-30')).toThrow();
    expect(() => rangoDeFechas('2026-12-10', '2026-12-01')).toThrow();
  });
});

describe('libro de Excel', () => {
  const base = {
    empresa: 'SIS',
    generadoPor: 'Victor Yepes',
    generadoEn: ahora,
    desde: null,
    hasta: null,
    nombreEstado: (c: string) => c,
    nombreEstadoOrden: (c: string) => c,
    nombreFrecuencia: (c: string) => c,
  };

  it('trae todas las hojas y una fila por solicitud', async () => {
    const solicitudes = [
      enriquecer(entrada(), ahora),
      enriquecer(entrada({ numero: 'MA-0002', estado: 'EN_PROCESO', fechaResolucion: null, fechaCierre: null }), ahora),
    ];
    const buffer = await construirInformeExcel({
      ...base,
      solicitudes,
      ordenes: [
        {
          numero: 'PV-1',
          plan: 'Plan PC',
          tipoEquipo: 'Portátil',
          frecuencia: 'SEMESTRAL',
          equipo: 'PC-01',
          sede: 'Sede norte',
          tecnico: null,
          fechaProgramada: ahora,
          estado: 'PROGRAMADA',
        },
      ],
      logo: null,
    });
    const libro = new ExcelJS.Workbook();
    await libro.xlsx.load(buffer as unknown as ArrayBuffer);
    expect(libro.worksheets.map((hoja) => hoja.name)).toEqual([
      'Resumen',
      'Solicitudes',
      'Categorías',
      'Áreas y sedes',
      'Equipos',
      'Técnicos',
      'Distribución',
      'Por mes y día',
      'Preventivos',
      'Cómo leerlo',
    ]);
    const hoja = libro.getWorksheet('Solicitudes')!;
    expect(hoja.getCell(8, 1).value).toBe('MA-0001');
    expect(hoja.getCell(9, 1).value).toBe('MA-0002');
    expect(hoja.getCell(10, 1).value).toBeNull();
  });

  it('con el periodo vacío igual entrega un libro válido y avisa que no hay datos', async () => {
    const buffer = await construirInformeExcel({ ...base, solicitudes: [], ordenes: [], logo: null });
    const libro = new ExcelJS.Workbook();
    await libro.xlsx.load(buffer as unknown as ArrayBuffer);
    expect(libro.getWorksheet('Solicitudes')!.getCell(8, 1).value).toBe('No hay solicitudes en el periodo elegido.');
  });
});

describe('servicio del informe (con base de datos simulada)', () => {
  it('convierte lo que devuelve la base en un Excel y respeta las fechas pedidas', async () => {
    const { ReportesService } = await import('./reportes.module');
    const consultas: unknown[] = [];
    const ticket = {
      numero: 'MA-0007',
      tipo: 'CORRECTIVO',
      canalOrigen: 'WEB',
      titulo: 'Sin internet',
      descripcion: 'No hay red',
      nivel: 'N2',
      estado: 'CERRADO',
      equipoId: 'e1',
      equipoNombre: null,
      equipoSerial: null,
      fechaCreacion: new Date('2026-12-02T15:00:00Z'),
      fechaObjetivoSolucion: new Date('2026-12-03T15:00:00Z'),
      fechaResolucion: new Date('2026-12-02T20:00:00Z'),
      fechaCierre: new Date('2026-12-02T21:00:00Z'),
      calificacion: 4,
      solucionAplicada: 'Se cambió el router',
      categoria: { nombre: 'Red' },
      subcategoria: null,
      prioridad: { nombre: 'Alta' },
      solicitante: { nombre: 'Ana Gómez', area: { nombre: 'Facturación' } },
      responsable: { nombre: 'Luis Pérez' },
      sede: { nombre: 'Sede norte' },
      ubicacion: { nombre: 'Piso 2' },
      equipo: { placa: 'PC-01', serial: 'S1', tipo: 'Portátil', marca: 'Dell', modelo: null },
      _count: { escalamientos: 1 },
    };
    const prisma = {
      ticket: { findMany: async (consulta: unknown) => (consultas.push(consulta), [ticket]) },
      ordenPreventiva: { findMany: async () => [] },
    };
    const servicio = new ReportesService(prisma as never);
    const buffer = await servicio.informeExcel('2026-12-01', '2026-12-31', 'Victor Yepes');
    const libro = new ExcelJS.Workbook();
    await libro.xlsx.load(buffer as unknown as ArrayBuffer);
    const hoja = libro.getWorksheet('Solicitudes')!;
    expect(hoja.getCell(8, 1).value).toBe('MA-0007');
    expect(hoja.getCell(8, 18).value).toBe('PC-01 · Portátil Dell · S1');
    expect(JSON.stringify(consultas[0])).toContain('2026-12-01T05:00:00.000Z');
  });
});
