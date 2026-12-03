import { Button, Input, Select } from 'antd';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ErrorHttp, api } from '../api/http';
import { claseNivel } from '../ui/etiquetas';

type Resumen = {
  porNivel: { nivel: string; total: number }[];
  satisfaccion: number;
  calificaciones: number;
  promedioHoras: number;
  cumplimientoAns: number;
  casosConMeta: number;
  atencionesAgente: number;
  resueltosPorIa: number;
  equipos: { equipoId: string | null; total: number }[];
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

export function ReportesPage() {
  const [vista, setVista] = useState<Vista>('resumen');
  const [resumen, setResumen] = useState<Resumen | null>(null);
  const [aviso, setAviso] = useState('');
  const [numero, setNumero] = useState('');
  const [trazabilidad, setTrazabilidad] = useState<Trazabilidad | null>(null);
  const [buscandoTrazabilidad, setBuscandoTrazabilidad] = useState(false);
  const [tecnicos, setTecnicos] = useState<TecnicoAtencion[]>([]);
  const [catalogoTecnicos, setCatalogoTecnicos] = useState<TecnicoAtencion[]>([]);
  const [tecnicoId, setTecnicoId] = useState<string>();
  const [cargandoTecnicos, setCargandoTecnicos] = useState(false);

  useEffect(() => {
    api<Resumen>('/api/reportes/servicio')
      .then(setResumen)
      .catch((error: unknown) => setAviso(error instanceof ErrorHttp ? error.message : 'No se pudieron cargar los reportes.'));
  }, []);

  useEffect(() => {
    if (vista !== 'tecnicos') {
      return;
    }
    setCargandoTecnicos(true);
    const query = tecnicoId ? `?tecnicoId=${encodeURIComponent(tecnicoId)}` : '';
    api<{ items: TecnicoAtencion[] }>(`/api/reportes/tecnicos${query}`)
      .then((cuerpo) => {
        setTecnicos(cuerpo.items);
        if (!tecnicoId) {
          setCatalogoTecnicos(cuerpo.items);
        }
      })
      .catch((error: unknown) => setAviso(error instanceof ErrorHttp ? error.message : 'No se pudo cargar el reporte por técnico.'))
      .finally(() => setCargandoTecnicos(false));
  }, [vista, tecnicoId]);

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
      setAviso('Escribe el número del ticket (ej. MA-0001).');
      return;
    }
    setBuscandoTrazabilidad(true);
    setAviso('');
    try {
      const cuerpo = await api<Trazabilidad>(`/api/reportes/trazabilidad?numero=${encodeURIComponent(valor)}`);
      setTrazabilidad(cuerpo);
    } catch (error) {
      setTrazabilidad(null);
      setAviso(error instanceof ErrorHttp ? error.message : 'No se pudo consultar la trazabilidad.');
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
          <p>Indicadores, trazabilidad por número de ticket y casos solucionados por técnico con niveles de atención.</p>
        </div>
      </div>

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

      {aviso && <p className="aviso-db">{aviso}</p>}

      {vista === 'resumen' && (
        <>
          {!resumen ? (
            <p>Cargando indicadores…</p>
          ) : (
            <>
              <div className="kpis" style={{ gridTemplateColumns: 'repeat(4, minmax(0, 1fr))' }}>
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
                          <td>{equipo.equipoId ?? 'Sin equipo'}</td>
                          <td>{equipo.total}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {resumen.equipos.length === 0 && <p>Sin datos de equipos.</p>}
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
                  {trazabilidad.ticket.estadoNombre} · <span className={claseNivel(trazabilidad.ticket.nivel)}>{trazabilidad.ticket.nivel}</span>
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
                  {[trazabilidad.ticket.equipoNombre, trazabilidad.ticket.equipoSerial ? `Serial: ${trazabilidad.ticket.equipoSerial}` : '']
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
            {cargandoTecnicos && <p>Cargando atenciones…</p>}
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
                    <p>Sin casos en validación o cerrados.</p>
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
                                  Respuestas: {ticket.respuestas.slice(-2).map((fila) => fila.contenido).join(' · ')}
                                </div>
                              )}
                            </td>
                            <td>
                              <span className={claseNivel(ticket.nivel)}>{ticket.nivel}</span>
                            </td>
                            <td>{ticket.estadoNombre}</td>
                            <td>{ticket.solicitante}</td>
                            <td>
                              {[ticket.equipoNombre, ticket.equipoSerial].filter(Boolean).join(' · ') || '—'}
                            </td>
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
