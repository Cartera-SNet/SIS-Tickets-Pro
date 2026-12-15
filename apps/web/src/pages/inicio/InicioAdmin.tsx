import {
  CheckCircleOutlined,
  FileProtectOutlined,
  InboxOutlined,
  RobotOutlined,
  ToolOutlined,
  WarningOutlined,
} from '@ant-design/icons';
import { Button } from 'antd';
import { useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { marcaTecnicoPedido } from '../../ui/asis';
import { claseAns, claseNivel, restanteAns } from '../../ui/etiquetas';
import { FilaKpis, type DatosKpi } from './Kpi';
import { usePanel } from './usePanel';

type PanelMesa = {
  abiertos: number;
  resueltosPorIaHoy: number;
  enN2N3: number;
  actasPendientes: number;
  preventivos: { porcentaje: number; programadas: number; conActa: number };
  porCategoria: { categoria: string; total: number }[];
  porNivel: { nivel: string; total: number }[];
  descartados: number;
  proximos: {
    id?: string;
    numero: string;
    titulo: string;
    nivel: string;
    fechaObjetivoSolucion: string;
  }[];
};

type PanelAdmin = {
  rol: 'ADMINISTRADOR';
  sinAsignar: number;
  pidenTecnico: number;
  vencidos: number;
  firmasRechazadas: number;
  tecnicosSinNivel: number;
  sinAsignarLista: {
    id: string;
    numero: string;
    titulo: string;
    nivel: string;
    asisEstado?: string | null;
    fechaObjetivoSolucion: string | null;
  }[];
  carga: { nombre: string; abiertos: number }[];
};

const COLOR_NIVEL: Record<string, string> = {
  N1: '#14a3a3',
  N2: '#e0a100',
  N3: '#e0413c',
};

function plural(cantidad: number, uno: string, varios: string): string {
  return `${cantidad} ${cantidad === 1 ? uno : varios}`;
}

export function InicioAdmin() {
  const navigate = useNavigate();
  const mesa = usePanel<PanelMesa>('/api/panel', 'No se pudo cargar el panel.');
  const mio = usePanel<PanelAdmin>('/api/panel/mio', 'No se pudo cargar el panel.');

  const maxCategoria = useMemo(() => Math.max(1, ...(mesa?.porCategoria.map((fila) => fila.total) ?? [1])), [mesa]);
  const maxCarga = useMemo(() => Math.max(1, ...(mio?.carga.map((fila) => fila.abiertos) ?? [1])), [mio]);
  const totalNivel = useMemo(() => (mesa?.porNivel.reduce((suma, fila) => suma + fila.total, 0) ?? 0) || 1, [mesa]);
  const dona = useMemo(() => {
    if (!mesa) return [];
    let acumulado = 0;
    return mesa.porNivel.map((fila) => {
      const porcentaje = (fila.total / totalNivel) * 100;
      const inicio = acumulado;
      acumulado += porcentaje;
      return { ...fila, porcentaje, inicio, color: COLOR_NIVEL[fila.nivel] ?? '#8ea3b5' };
    });
  }, [mesa, totalNivel]);

  if (!mesa || !mio) return null;

  const conic = dona.map((parte) => `${parte.color} ${parte.inicio}% ${parte.inicio + parte.porcentaje}%`).join(', ');
  const kpis: DatosKpi[] = [
    {
      clave: 'sinAsignar',
      etiqueta: 'Sin asignar',
      valor: mio.sinAsignar,
      tono: mio.sinAsignar > 0 ? 'rojo' : 'verde',
      icono: <InboxOutlined />,
      alTocar: () => navigate('/tickets/asignacion'),
    },
    {
      clave: 'vencidos',
      etiqueta: 'Vencidos',
      valor: mio.vencidos,
      tono: mio.vencidos > 0 ? 'rojo' : 'verde',
      icono: <WarningOutlined />,
      alTocar: () => navigate('/tickets'),
    },
    {
      clave: 'escalados',
      etiqueta: 'En N2 / N3',
      valor: mesa.enN2N3,
      tono: 'ambar',
      icono: <ToolOutlined />,
      alTocar: () => navigate('/tickets'),
    },
    {
      clave: 'actas',
      etiqueta: 'Actas pendientes',
      valor: mesa.actasPendientes,
      tono: 'azul',
      icono: <FileProtectOutlined />,
      alTocar: () => navigate('/actas'),
    },
    {
      clave: 'ia',
      etiqueta: 'Resueltos por IA hoy',
      valor: mesa.resueltosPorIaHoy,
      tono: 'morado',
      icono: <RobotOutlined />,
    },
    {
      clave: 'preventivos',
      etiqueta: 'Preventivos del mes',
      valor: `${mesa.preventivos.porcentaje}%`,
      tono: 'verde',
      icono: <CheckCircleOutlined />,
      alTocar: () => navigate('/preventivo'),
    },
  ];

  const avisos: { clave: string; texto: string; ruta: string; accion: string }[] = [];
  if (mio.pidenTecnico > 0) {
    avisos.push({
      clave: 'piden-tecnico',
      texto: `${plural(mio.pidenTecnico, 'caso espera', 'casos esperan')} un técnico`,
      ruta: '/tickets/asignacion',
      accion: 'Asignar',
    });
  }
  if (mio.vencidos > 0) {
    avisos.push({
      clave: 'vencidos',
      texto: plural(mio.vencidos, 'ticket vencido', 'tickets vencidos'),
      ruta: '/tickets',
      accion: 'Ver tickets',
    });
  }
  if (mio.sinAsignar > 0) {
    avisos.push({
      clave: 'sin-asignar',
      texto: plural(mio.sinAsignar, 'ticket sin asignar', 'tickets sin asignar'),
      ruta: '/tickets/asignacion',
      accion: 'Asignar',
    });
  }
  if (mio.firmasRechazadas > 0) {
    avisos.push({
      clave: 'firmas',
      texto: `${plural(mio.firmasRechazadas, 'firma rechazada', 'firmas rechazadas')}`,
      ruta: '/actas',
      accion: 'Ver actas',
    });
  }
  if (mio.tecnicosSinNivel > 0) {
    avisos.push({
      clave: 'niveles',
      texto: `${plural(mio.tecnicosSinNivel, 'técnico sin niveles', 'técnicos sin niveles')}`,
      ruta: '/configuracion/usuarios',
      accion: 'Asignar niveles',
    });
  }
  if (mesa.descartados > 0) {
    avisos.push({
      clave: 'descartes',
      texto: `${plural(mesa.descartados, 'caso descartado', 'casos descartados')} por revisar`,
      ruta: '/tickets/descartes',
      accion: 'Revisar',
    });
  }

  return (
    <>
      <FilaKpis kpis={kpis} />

      <div className="panel-rejilla">
        <article className="panel-tarjeta">
          <div className="panel-titulo">
            <h2>Tickets sin asignar</h2>
            <Link to="/tickets/asignacion">Asignar tickets</Link>
          </div>
          {mio.sinAsignarLista.length === 0 ? (
            <p className="vacio-suave">Todos los tickets tienen responsable.</p>
          ) : (
            <ul className="lista-casos">
              {mio.sinAsignarLista.map((caso) => (
                <li key={caso.id}>
                  <Link className="caso-fila" to={`/tickets/${caso.id}`}>
                    <span className={claseNivel(caso.nivel)}>{caso.nivel}</span>
                    <span className="caso-texto">
                      <strong>{caso.numero}</strong> · {caso.titulo}
                      {marcaTecnicoPedido(caso.asisEstado) && (
                        <span className="chip chip-peligro chip-aparte">{marcaTecnicoPedido(caso.asisEstado)}</span>
                      )}
                    </span>
                    <span className={`caso-estado ${claseAns(caso.fechaObjetivoSolucion)}`}>
                      {restanteAns(caso.fechaObjetivoSolucion)}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </article>

        <article className="panel-tarjeta">
          <div className="panel-titulo">
            <h2>Carga de cada técnico</h2>
            <span className="chip-suave">Abiertos</span>
          </div>
          {mio.carga.length === 0 ? (
            <p className="vacio-suave">Aún no hay técnicos activos.</p>
          ) : (
            mio.carga.map((fila) => (
              <div className="barra-cat" key={fila.nombre}>
                <span title={fila.nombre}>{fila.nombre}</span>
                <div className="barra-pista" aria-hidden="true">
                  <div className="barra-lleno" style={{ width: `${(fila.abiertos / maxCarga) * 100}%` }} />
                </div>
                <strong>{fila.abiertos}</strong>
              </div>
            ))
          )}
        </article>
      </div>

      <div className="panel-rejilla panel-rejilla-baja">
        <article className="tabla-caja">
          <div className="panel-titulo">
            <h2>Próximos a vencer</h2>
            <Link to="/tickets">Ver bandeja</Link>
          </div>
          {mesa.proximos.length === 0 ? (
            <p className="vacio-suave">No hay casos por vencer en las próximas 48 horas.</p>
          ) : (
            <table className="tabla-sis">
              <thead>
                <tr>
                  <th>Ticket</th>
                  <th>Asunto</th>
                  <th>Nivel</th>
                  <th>Vence en</th>
                </tr>
              </thead>
              <tbody>
                {mesa.proximos.map((fila) => (
                  <tr key={fila.numero}>
                    <td>{fila.id ? <Link to={`/tickets/${fila.id}`}>{fila.numero}</Link> : fila.numero}</td>
                    <td>{fila.titulo}</td>
                    <td>
                      <span className={claseNivel(fila.nivel)}>{fila.nivel}</span>
                    </td>
                    <td className={claseAns(fila.fechaObjetivoSolucion)}>{restanteAns(fila.fechaObjetivoSolucion)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </article>

        <article className="panel-tarjeta">
          <div className="panel-titulo">
            <h2>Requiere atención</h2>
          </div>
          {avisos.length === 0 ? (
            <p className="vacio-suave">Todo en orden.</p>
          ) : (
            <ul className="lista-casos">
              {avisos.map((aviso) => (
                <li key={aviso.clave} className="caso-fila caso-fila-fija">
                  <span className="caso-icono caso-icono-aviso" aria-hidden="true">
                    <WarningOutlined />
                  </span>
                  <span className="caso-texto">{aviso.texto}</span>
                  <Button size="small" onClick={() => navigate(aviso.ruta)}>
                    {aviso.accion}
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </article>
      </div>

      <div className="panel-rejilla">
        <article className="panel-tarjeta">
          <div className="panel-titulo">
            <h2>Tickets por categoría · 30 días</h2>
            <span className="chip-suave">En vivo</span>
          </div>
          {mesa.porCategoria.length === 0 && <p className="vacio-suave">Sin datos en el periodo.</p>}
          {mesa.porCategoria.map((fila) => (
            <div className="barra-cat" key={fila.categoria}>
              <span title={fila.categoria}>{fila.categoria}</span>
              <div className="barra-pista" aria-hidden="true">
                <div className="barra-lleno" style={{ width: `${(fila.total / maxCategoria) * 100}%` }} />
              </div>
              <strong>{fila.total}</strong>
            </div>
          ))}
        </article>

        <article className="panel-tarjeta">
          <div className="panel-titulo">
            <h2>Distribución por nivel</h2>
            <span className="chip-suave">SLA</span>
          </div>
          <div className="dona-caja">
            <div
              className="dona-svg"
              style={{
                borderRadius: '50%',
                background: `conic-gradient(${conic || 'var(--border) 0 100%'})`,
                mask: 'radial-gradient(circle at center, transparent 48%, #000 49%)',
                WebkitMask: 'radial-gradient(circle at center, transparent 48%, #000 49%)',
              }}
              role="img"
              aria-label={`Total ${totalNivel} tickets por nivel`}
            />
            <div className="dona-leyenda">
              {dona.map((parte) => (
                <div key={parte.nivel}>
                  <i style={{ background: parte.color }} />
                  {parte.nivel}: {parte.total} ({Math.round(parte.porcentaje)}%)
                </div>
              ))}
            </div>
          </div>
        </article>
      </div>
    </>
  );
}
