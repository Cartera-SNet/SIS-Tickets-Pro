import { DatePicker, Button, Input, Select } from 'antd';
import { FileExcelOutlined } from '@ant-design/icons';
import { useEffect, useMemo, useState } from 'react';
import { useAlerta } from '../ui/alerta';
import { useEmpresaActiva } from '../ui/empresa-activa';
import { Link } from 'react-router-dom';
import { ErrorHttp, api, descargarArchivo } from '../api/http';
import { claseNivel } from '../ui/etiquetas';
import { Cargando } from '../ui/Cargando';

type Resumen = {
  porNivel: { nivel: string; total: number }[];
  satisfaccion: number;
  calificaciones: number;
  promedioHoras: number;
  cumplimientoAns: number;
  casosConMeta: number;
  atencionesAgente: number;
  resueltosPorIa: number;
  equipos: { equipoId: string | null; nombre?: string; total: number }[];
};

type EventoTrazabilidad = {
  fecha: string;
  tipo: string;
  etiqueta: string;
  quien: string;
  narracion: string;
};

type Trazabilidad = {
  ticket: {
    id: string;
    numero: string;
    titulo: string;
    estado: string;
    estadoNombre: string;
    nivel: string;
    solicitante: { id: string; nombre: string };
    responsable: { id: string; nombre: string } | null;
    equipoNombre: string | null;
    equipoSerial: string | null;
    solucionAplicada: string | null;
    fechaCreacion: string;
    fechaResolucion: string | null;
    fechaCierre: string | null;
  };
  eventos: EventoTrazabilidad[];
};

type TecnicoAtencion = {
  tecnico: { id: string; nombre: string; rol: string; niveles: string[] };
  total: number;
  tickets: {
    id: string;
    numero: string;
    titulo: string;
    estadoNombre: string;
    nivel: string;
    solicitante: string;
    equipoNombre: string | null;
    equipoSerial: string | null;
    solucionAplicada: string | null;
    calificacion: number | null;
    fechaCreacion: string;
    fechaResolucion: string | null;
    fechaCierre: string | null;
    respuestas: { fecha: string; contenido: string; autorTipo: string }[];
    escalamientos: { fecha: string; de: string; a: string; motivo: string }[];
    linea: { fecha: string; etiqueta: string; quien: string; narracion: string }[];
  }[];
};

type Vista = 'resumen' | 'trazabilidad' | 'tecnicos';

type Periodo = 'mes' | 'mes-pasado' | 'tres-meses' | 'anio' | 'todo' | 'elegir';

const dos = (n: number) => String(n).padStart(2, '0');
const comoTexto = (f: Date) => `${f.getFullYear()}-${dos(f.getMonth() + 1)}-${dos(f.getDate())}`;

/** Fechas (año-mes-día) de cada opción del selector de periodo. «Todo el historial» no lleva fechas. */
function fechasDelPeriodo(periodo: Exclude<Periodo, 'elegir'>, hoy = new Date()): { desde?: string; hasta?: string } {
  const anio = hoy.getFullYear();
  const mes = hoy.getMonth();
  switch (periodo) {
    case 'mes':
      return { desde: comoTexto(new Date(anio, mes, 1)), hasta: comoTexto(hoy) };
    case 'mes-pasado':
      return { desde: comoTexto(new Date(anio, mes - 1, 1)), hasta: comoTexto(new Date(anio, mes, 0)) };
    case 'tres-meses':
      return { desde: comoTexto(new Date(anio, mes - 2, 1)), hasta: comoTexto(hoy) };
    case 'anio':
      return { desde: `${anio}-01-01`, hasta: comoTexto(hoy) };
    default:
      return {};
  }
}

const OPCIONES_PERIODO: { value: Periodo; label: string }[] = [
  { value: 'mes', label: 'Este mes' },
  { value: 'mes-pasado', label: 'Mes pasado' },
  { value: 'tres-meses', label: 'Últimos 3 meses' },
  { value: 'anio', label: 'Este año' },
  { value: 'todo', label: 'Todo el historial' },
  { value: 'elegir', label: 'Elegir fechas…' },
];

function DescargaExcel() {
  const alertar = useAlerta();
  const { sedeId: sedeActiva } = useEmpresaActiva();
  const [periodo, setPeriodo] = useState<Periodo>('mes');
  const [rango, setRango] = useState<[string, string] | null>(null);
  const [generando, setGenerando] = useState(false);

  async function descargar() {
    const fechas = periodo === 'elegir' ? { desde: rango?.[0], hasta: rango?.[1] } : fechasDelPeriodo(periodo);
    if (periodo === 'elegir' && (!fechas.desde || !fechas.hasta)) {
      alertar('Elige las fechas del informe.');
      return;
    }
    const consulta = new URLSearchParams();
    if (fechas.desde) consulta.set('desde', fechas.desde);
    if (fechas.hasta) consulta.set('hasta', fechas.hasta);
    if (sedeActiva) consulta.set('sede', sedeActiva);
    setGenerando(true);
    try {
      await descargarArchivo(`/api/reportes/informe-excel?${consulta.toString()}`, 'Informe-Mesa-de-Ayuda-SIS.xlsx');
    } catch (error) {
      alertar(error instanceof ErrorHttp ? error.message : 'No se pudo generar el informe. Intenta de nuevo.');
    } finally {
      setGenerando(false);
    }
  }

  return (
    <section className="panel-tarjeta descarga-excel">
      <span className="descarga-icono" aria-hidden="true">
        <FileExcelOutlined />
      </span>
      <div className="descarga-texto">
        <strong>Informe en Excel</strong>
        <span>Todas las solicitudes y mantenimientos del periodo, listos para analizar.</span>
      </div>
      <div className="descarga-controles">
        <Select<Periodo>
          value={periodo}
          onChange={setPeriodo}
          options={OPCIONES_PERIODO}
          style={{ minWidth: 180 }}
          aria-label="Periodo del informe"
        />
        {periodo === 'elegir' && (
          <DatePicker.RangePicker
            format="YYYY-MM-DD"
            placeholder={['Desde', 'Hasta']}
            onChange={(_fechas, textos) => setRango(textos[0] && textos[1] ? [textos[0], textos[1]] : null)}
          />
        )}
        <Button type="primary" icon={<FileExcelOutlined />} loading={generando} onClick={() => void descargar()}>
          Descargar Excel
        </Button>
      </div>
    </section>
  );
}

export function ReportesPage() {
  const { sedeId: sedeActiva } = useEmpresaActiva();
  const sedeConsulta = sedeActiva ? `sede=${sedeActiva}` : '';
  const [vista, setVista] = useState<Vista>('resumen');
  const [resumen, setResumen] = useState<Resumen | null>(null);
  const alertar = useAlerta();
  const [numero, setNumero] = useState('');
  const [trazabilidad, setTrazabilidad] = useState<Trazabilidad | null>(null);
  const [buscandoTrazabilidad, setBuscandoTrazabilidad] = useState(false);
  const [tecnicos, setTecnicos] = useState<TecnicoAtencion[]>([]);
  const [catalogoTecnicos, setCatalogoTecnicos] = useState<TecnicoAtencion[]>([]);
  const [tecnicoId, setTecnicoId] = useState<string>();
  const [cargandoTecnicos, setCargandoTecnicos] = useState(false);

  useEffect(() => {
    api<Resumen>(`/api/reportes/servicio${sedeConsulta ? `?${sedeConsulta}` : ''}`)
      .then(setResumen)
      .catch((error: unknown) =>
        alertar(error instanceof ErrorHttp ? error.message : 'No se pudieron cargar los reportes.'),
      );
  }, [sedeActiva]);

  useEffect(() => {
    if (vista !== 'tecnicos') {
      return;
    }
    setCargandoTecnicos(true);
    const partes = [tecnicoId ? `tecnicoId=${encodeURIComponent(tecnicoId)}` : '', sedeConsulta].filter(Boolean);
    const query = partes.length ? `?${partes.join('&')}` : '';
    api<{ items: TecnicoAtencion[] }>(`/api/reportes/tecnicos${query}`)
      .then((cuerpo) => {
        setTecnicos(cuerpo.items);
        if (!tecnicoId) {
          setCatalogoTecnicos(cuerpo.items);
        }
      })
      .catch((error: unknown) =>
        alertar(error instanceof ErrorHttp ? error.message : 'No se pudo cargar el reporte por técnico.'),
      )
      .finally(() => setCargandoTecnicos(false));
  }, [vista, tecnicoId, sedeActiva]);

  const opcionesTecnicos = useMemo(
    () =>
      (catalogoTecnicos.length ? catalogoTecnicos : tecnicos).map((item) => ({
        value: item.tecnico.id,
        label: `${item.tecnico.nombre} · ${item.tecnico.niveles.join(', ') || item.tecnico.rol}`,
      })),
    [catalogoTecnicos, tecnicos],
  );

  async function buscarTrazabilidad() {
    const valor = numero.trim();
    if (!valor) {
      alertar('Escribe el número del ticket (ej. MA-0001).');
      return;
    }
    setBuscandoTrazabilidad(true);
    alertar('');
    try {
      const cuerpo = await api<Trazabilidad>(
        `/api/reportes/trazabilidad?numero=${encodeURIComponent(valor)}${sedeConsulta ? `&${sedeConsulta}` : ''}`,
      );
      setTrazabilidad(cuerpo);
    } catch (error) {
      setTrazabilidad(null);
      alertar(error instanceof ErrorHttp ? error.message : 'No se pudo consultar la trazabilidad.');
    } finally {
      setBuscandoTrazabilidad(false);
    }
  }

  const maxNivel = Math.max(1, ...(resumen?.porNivel.map((fila) => fila.total) ?? [1]));

  return (
    <section>
      <div className="pagina-cabecera">
        <div>
          <h1>Reportes de servicio</h1>
          <p>
            Indicadores, trazabilidad por número de ticket y casos solucionados por técnico con niveles de atención.
          </p>
        </div>
      </div>

      <DescargaExcel />

      <div className="pestanas" style={{ marginBottom: 16 }}>
        <Button type={vista === 'resumen' ? 'primary' : 'default'} onClick={() => setVista('resumen')}>
          Resumen
        </Button>
        <Button type={vista === 'trazabilidad' ? 'primary' : 'default'} onClick={() => setVista('trazabilidad')}>
          Trazabilidad por ticket
        </Button>
        <Button type={vista === 'tecnicos' ? 'primary' : 'default'} onClick={() => setVista('tecnicos')}>
          Por técnico
        </Button>
      </div>

      {vista === 'resumen' && (
        <>
          {!resumen ? (
            <Cargando texto="Cargando indicadores…" />
          ) : (
            <>
              <div className="kpis kpis-cuatro">
                <article className="kpi morado">
                  <span>Resueltos por IA</span>
                  <strong>{resumen.resueltosPorIa}</strong>
                </article>
                <article className="kpi verde">
                  <span>Cumplimiento ANS</span>
                  <strong>{resumen.cumplimientoAns}%</strong>
                </article>
                <article className="kpi ambar">
                  <span>Satisfacción</span>
                  <strong>{Number(resumen.satisfaccion).toFixed(1)}</strong>
                </article>
                <article className="kpi azul">
                  <span>Horas promedio a resuelto</span>
                  <strong>{resumen.promedioHoras}</strong>
                </article>
              </div>

              <div className="panel-rejilla">
                <article className="panel-tarjeta">
                  <h2>Tickets por nivel</h2>
                  {resumen.porNivel.map((fila) => (
                    <div className="barra-cat" key={fila.nivel}>
                      <span className={claseNivel(fila.nivel)}>{fila.nivel}</span>
                      <div className="barra-pista" aria-hidden="true">
                        <div className="barra-lleno" style={{ width: `${(fila.total / maxNivel) * 100}%` }} />
                      </div>
                      <strong>{fila.total}</strong>
                    </div>
                  ))}
                  <p className="dona-nota">
                    Atenciones del agente: {resumen.atencionesAgente} · Casos con meta ANS: {resumen.casosConMeta} ·
                    Calificaciones: {resumen.calificaciones}
                  </p>
                </article>

                <article className="panel-tarjeta">
                  <h2>Equipos con más casos</h2>
                  <table className="tabla-sis">
                    <thead>
                      <tr>
                        <th>#</th>
                        <th>Equipo</th>
                        <th>Casos</th>
                      </tr>
                    </thead>
                    <tbody>
                      {resumen.equipos.map((equipo, indice) => (
                        <tr key={equipo.equipoId ?? `sin-${indice}`}>
                          <td>{indice + 1}</td>
                          <td>
                            {equipo.equipoId ? (
                              <Link to={`/preventivo/equipos/${equipo.equipoId}`}>{equipo.nombre ?? 'Equipo'}</Link>
                            ) : (
                              'Sin equipo'
                            )}
                          </td>
                          <td>{equipo.total}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {resumen.equipos.length === 0 && <p className="vacio-suave">Sin datos de equipos.</p>}
                </article>
              </div>
            </>
          )}
        </>
      )}

      {vista === 'trazabilidad' && (
        <article className="panel-tarjeta">
          <h2>Trazabilidad detallada</h2>
          <p>Consulta por número: creación, asignación, respuestas, escalamientos, solución y cierre.</p>
          <div className="filtros-fila" style={{ flexWrap: 'wrap', marginBottom: 16 }}>
            <Input
              style={{ maxWidth: 260 }}
              value={numero}
              onChange={(evento) => setNumero(evento.target.value)}
              placeholder="MA-0001"
              onPressEnter={() => void buscarTrazabilidad()}
            />
            <Button type="primary" loading={buscandoTrazabilidad} onClick={() => void buscarTrazabilidad()}>
              Consultar
            </Button>
          </div>

          {trazabilidad && (
            <>
              <div className="dato-fila">
                <span>Ticket</span>
                <span>
                  <Link to={`/tickets/${trazabilidad.ticket.id}`}>{trazabilidad.ticket.numero}</Link> ·{' '}
                  {trazabilidad.ticket.titulo}
                </span>
              </div>
              <div className="dato-fila">
                <span>Estado / nivel</span>
                <span>
                  {trazabilidad.ticket.estadoNombre} ·{' '}
                  <span className={claseNivel(trazabilidad.ticket.nivel)}>{trazabilidad.ticket.nivel}</span>
                </span>
              </div>
              <div className="dato-fila">
                <span>Solicitante</span>
                <span>{trazabilidad.ticket.solicitante.nombre}</span>
              </div>
              <div className="dato-fila">
                <span>Responsable</span>
                <span>{trazabilidad.ticket.responsable?.nombre ?? 'Sin asignar'}</span>
              </div>
              <div className="dato-fila">
                <span>Equipo</span>
                <span>
                  {[
                    trazabilidad.ticket.equipoNombre,
                    trazabilidad.ticket.equipoSerial ? `Serial: ${trazabilidad.ticket.equipoSerial}` : '',
                  ]
                    .filter(Boolean)
                    .join(' · ') || '—'}
                </span>
              </div>
              <div className="dato-fila">
                <span>Solución</span>
                <span>{trazabilidad.ticket.solucionAplicada || '—'}</span>
              </div>
              <div className="dato-fila">
                <span>Cierre</span>
                <span>
                  {trazabilidad.ticket.fechaCierre
                    ? new Date(trazabilidad.ticket.fechaCierre).toLocaleString('es-CO')
                    : 'Pendiente'}
                </span>
              </div>

              <ol className="linea-tiempo" style={{ marginTop: 20 }}>
                {trazabilidad.eventos.map((evento, indice) => (
                  <li key={`${evento.fecha}-${indice}`}>
                    <time>{new Date(evento.fecha).toLocaleString('es-CO')}</time>
                    <strong>{evento.etiqueta}</strong>
                    <span>
                      {evento.quien}
                      {evento.narracion ? ` — ${evento.narracion}` : ''}
                    </span>
                  </li>
                ))}
              </ol>
            </>
          )}
        </article>
      )}

      {vista === 'tecnicos' && (
        <div className="panel-rejilla" style={{ gridTemplateColumns: '1fr' }}>
          <article className="panel-tarjeta">
            <h2>Tickets solucionados por técnico</h2>
            <p>Incluye nivel de atención, respuestas, escalamientos y detalle de la solución.</p>
            <div className="filtros-fila" style={{ marginBottom: 16 }}>
              <Select
                allowClear
                placeholder="Todos los técnicos"
                style={{ minWidth: 280 }}
                value={tecnicoId}
                onChange={(valor) => setTecnicoId(valor)}
                options={opcionesTecnicos}
              />
            </div>
            {cargandoTecnicos && <Cargando texto="Cargando atenciones…" />}
            {!cargandoTecnicos && tecnicos.length === 0 && (
              <p className="vacio-suave">Aún no hay técnicos con casos.</p>
            )}
            {!cargandoTecnicos &&
              tecnicos.map((bloque) => (
                <div key={bloque.tecnico.id} style={{ marginBottom: 28 }}>
                  <h3 style={{ marginBottom: 8 }}>
                    {bloque.tecnico.nombre}{' '}
                    <span className="dona-nota">
                      · Niveles {bloque.tecnico.niveles.join(', ') || '—'} · {bloque.total} caso(s)
                    </span>
                  </h3>
                  {bloque.tickets.length === 0 ? (
                    <p className="vacio-suave">Sin casos en validación o cerrados.</p>
                  ) : (
                    <table className="tabla-sis">
                      <thead>
                        <tr>
                          <th>Ticket</th>
                          <th>Nivel</th>
                          <th>Estado</th>
                          <th>Solicitante</th>
                          <th>Equipo</th>
                          <th>Solución</th>
                          <th>Cierre</th>
                        </tr>
                      </thead>
                      <tbody>
                        {bloque.tickets.map((ticket) => (
                          <tr key={ticket.id}>
                            <td>
                              <Link to={`/tickets/${ticket.id}`}>{ticket.numero}</Link>
                              <div className="dona-nota">{ticket.titulo}</div>
                              {ticket.escalamientos.length > 0 && (
                                <div className="dona-nota">
                                  Escalado:{' '}
                                  {ticket.escalamientos
                                    .map((fila) => `${fila.de}→${fila.a}${fila.motivo ? ` (${fila.motivo})` : ''}`)
                                    .join('; ')}
                                </div>
                              )}
                              {ticket.respuestas.length > 0 && (
                                <div className="dona-nota">
                                  Respuestas:{' '}
                                  {ticket.respuestas
                                    .slice(-2)
                                    .map((fila) => fila.contenido)
                                    .join(' · ')}
                                </div>
                              )}
                            </td>
                            <td>
                              <span className={claseNivel(ticket.nivel)}>{ticket.nivel}</span>
                            </td>
                            <td>{ticket.estadoNombre}</td>
                            <td>{ticket.solicitante}</td>
                            <td>{[ticket.equipoNombre, ticket.equipoSerial].filter(Boolean).join(' · ') || '—'}</td>
                            <td>{ticket.solucionAplicada || '—'}</td>
                            <td>
                              {ticket.fechaCierre
                                ? new Date(ticket.fechaCierre).toLocaleString('es-CO')
                                : ticket.fechaResolucion
                                  ? new Date(ticket.fechaResolucion).toLocaleString('es-CO')
                                  : '—'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              ))}
          </article>
        </div>
      )}
    </section>
  );
}
