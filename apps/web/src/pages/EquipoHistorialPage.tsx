import { Button } from 'antd';
import { useEffect, useState } from 'react';
import { useAlerta } from '../ui/alerta';
import { Link, useParams } from 'react-router-dom';
import { ErrorHttp, api } from '../api/http';
import { claseEstado, etiquetaEstado } from '../ui/etiquetas';
import { CargandoOError } from '../ui/Cargando';

/**
 * Pantalla del documento v3.1: historial por equipo.
 * Muestra preventivos (órdenes PV) y correctivos (tickets MA) del mismo activo.
 */

type ActaResumen = { id: string; numero: string; version: number; estado: string };
type Historial = {
  equipo: {
    id: string;
    placa: string | null;
    serial: string | null;
    tipo: string;
    marca: string | null;
    modelo: string | null;
    estado: string;
    sede: { nombre: string } | null;
    area: { nombre: string } | null;
    empresa: { codigo: string; nombre: string } | null;
  };
  preventivos: {
    id: string;
    numero: string;
    estado: string;
    fecha: string;
    plan: string;
    frecuencia: string;
    actas: ActaResumen[];
  }[];
  correctivos: { id: string; numero: string; titulo: string; estado: string; fechaCreacion: string }[];
};

const ETIQUETA_ORDEN: Record<string, string> = {
  PROGRAMADA: 'Programada',
  ASIGNADA: 'Asignada',
  EN_EJECUCION: 'En ejecución',
  PENDIENTE_DE_FIRMA: 'Pendiente de firma',
  CERRADA_CON_ACTA: 'Ejecutada con acta',
  REPROGRAMADA: 'Reprogramada',
  VENCIDA: 'Vencida',
};

const ETIQUETA_FREQ: Record<string, string> = {
  TRIMESTRAL: 'Trimestral',
  SEMESTRAL: 'Semestral',
  ANUAL: 'Anual',
};

function formatearFecha(valor: string) {
  const fecha = new Date(valor);
  if (Number.isNaN(fecha.getTime())) return '—';
  return fecha.toLocaleDateString('es-CO', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function EquipoHistorialPage() {
  const { id = '' } = useParams();
  const [historial, setHistorial] = useState<Historial | null>(null);
  const [errorCarga, setErrorCarga] = useState('');
  const alertar = useAlerta();

  useEffect(() => {
    api<Historial>(`/api/preventivo/equipos/${id}/historial`)
      .then(setHistorial)
      .catch((error: unknown) => {
        const mensaje = error instanceof ErrorHttp ? error.message : 'No hay historial.';
        setErrorCarga(mensaje);
        alertar(mensaje, 'error');
      });
  }, [id, alertar]);

  if (!historial) {
    return (
      <section>
        <CargandoOError error={errorCarga} texto="Cargando el historial del equipo…" />
        <Link to="/preventivo">Volver a preventivo</Link>
      </section>
    );
  }

  const { equipo } = historial;
  const titulo = [equipo.placa, equipo.serial].filter(Boolean).join(' · ') || 'Equipo';

  return (
    <section>
      <div className="pagina-cabecera">
        <div>
          <h1>Historial del equipo</h1>
          <p>
            {titulo} · {equipo.tipo}
            {equipo.sede ? ` · ${equipo.sede.nombre}` : ''}
            {equipo.area ? ` · ${equipo.area.nombre}` : ''}
          </p>
        </div>
        <div className="filtros-fila">
          <Link to="/inventario">Inventario</Link>
          <Link to="/preventivo">
            <Button type="primary">Volver a preventivo</Button>
          </Link>
        </div>
      </div>

      <article className="panel-tarjeta" style={{ marginBottom: 14 }}>
        <h2 style={{ marginTop: 0 }}>Datos del equipo</h2>
        <p style={{ marginTop: 0, color: 'var(--text-muted)', fontSize: 13 }}>
          Vista del documento: todos los preventivos y correctivos del activo, con sus actas, para decidir reparación o
          reemplazo.
        </p>
        <table className="tabla-sis">
          <tbody>
            <tr>
              <th style={{ textAlign: 'left', width: '28%' }}>Identificador</th>
              <td>{titulo}</td>
            </tr>
            <tr>
              <th style={{ textAlign: 'left' }}>Tipo</th>
              <td>{equipo.tipo}</td>
            </tr>
            <tr>
              <th style={{ textAlign: 'left' }}>Marca / modelo</th>
              <td>{[equipo.marca, equipo.modelo].filter(Boolean).join(' · ') || '—'}</td>
            </tr>
            <tr>
              <th style={{ textAlign: 'left' }}>Empresa</th>
              <td>{equipo.empresa ? `${equipo.empresa.codigo} · ${equipo.empresa.nombre}` : '—'}</td>
            </tr>
            <tr>
              <th style={{ textAlign: 'left' }}>Sede / área</th>
              <td>{[equipo.sede?.nombre, equipo.area?.nombre].filter(Boolean).join(' · ') || '—'}</td>
            </tr>
            <tr>
              <th style={{ textAlign: 'left' }}>Estado</th>
              <td>{equipo.estado}</td>
            </tr>
          </tbody>
        </table>
      </article>

      <div className="panel-rejilla">
        <article className="panel-tarjeta">
          <h2>Preventivos ({historial.preventivos.length})</h2>
          <p style={{ marginTop: 0, fontSize: 13, color: 'var(--text-muted)' }}>
            Órdenes PV del plan preventivo. Si está vacío, aún no se generaron visitas para este equipo.
          </p>
          {historial.preventivos.length === 0 ? (
            <p>
              Sin órdenes preventivas. Configura un plan del tipo <strong>{equipo.tipo}</strong> y genera órdenes en{' '}
              <Link to="/preventivo">Mant. preventivo</Link>.
            </p>
          ) : (
            <div className="tabla-scroll">
              <table className="tabla-sis">
                <thead>
                  <tr>
                    <th>Orden</th>
                    <th>Plan</th>
                    <th>Fecha</th>
                    <th>Estado</th>
                    <th>Acta</th>
                  </tr>
                </thead>
                <tbody>
                  {historial.preventivos.map((orden) => (
                    <tr key={orden.id}>
                      <td>
                        <Link to={`/preventivo/ordenes/${orden.id}`}>{orden.numero}</Link>
                      </td>
                      <td>
                        {orden.plan}
                        <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                          {ETIQUETA_FREQ[orden.frecuencia] ?? orden.frecuencia}
                        </div>
                      </td>
                      <td>{formatearFecha(orden.fecha)}</td>
                      <td>
                        <span className={claseEstado(orden.estado)}>
                          {ETIQUETA_ORDEN[orden.estado] ?? orden.estado}
                        </span>
                      </td>
                      <td>
                        {orden.actas.length === 0
                          ? '—'
                          : orden.actas.map((acta) => (
                              <div key={acta.id}>
                                <Link to={`/actas/${acta.id}`}>{acta.numero}</Link>
                              </div>
                            ))}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </article>

        <article className="panel-tarjeta">
          <h2>Correctivos ({historial.correctivos.length})</h2>
          <p style={{ marginTop: 0, fontSize: 13, color: 'var(--text-muted)' }}>
            Tickets MA asociados a este equipo (fallas reportadas / atención correctiva).
          </p>
          {historial.correctivos.length === 0 ? (
            <p className="vacio-suave">Sin tickets correctivos vinculados a este equipo.</p>
          ) : (
            <div className="tabla-scroll">
              <table className="tabla-sis">
                <thead>
                  <tr>
                    <th>Ticket</th>
                    <th>Asunto</th>
                    <th>Fecha</th>
                    <th>Estado</th>
                  </tr>
                </thead>
                <tbody>
                  {historial.correctivos.map((ticket) => (
                    <tr key={ticket.id}>
                      <td>
                        <Link to={`/tickets/${ticket.id}`}>{ticket.numero}</Link>
                      </td>
                      <td>{ticket.titulo}</td>
                      <td>{formatearFecha(ticket.fechaCreacion)}</td>
                      <td>
                        <span className={claseEstado(ticket.estado)}>{etiquetaEstado(ticket.estado)}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </article>
      </div>
    </section>
  );
}
