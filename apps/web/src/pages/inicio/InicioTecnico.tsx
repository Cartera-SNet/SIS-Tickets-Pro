import {
  CalendarOutlined,
  ClockCircleOutlined,
  FileProtectOutlined,
  ThunderboltOutlined,
  WarningOutlined,
} from '@ant-design/icons';
import { Link, useNavigate } from 'react-router-dom';
import { claseAns, claseNivel, restanteAns } from '../../ui/etiquetas';
import { FilaKpis } from './Kpi';
import { useEmpresaActiva } from '../../ui/empresa-activa';
import { usePanel } from './usePanel';

type PanelTecnico = {
  rol: 'TECNICO';
  asignados: number;
  vencidos: number;
  porVencer: number;
  actasPorFirmar: number;
  paraAtender: {
    id: string;
    numero: string;
    titulo: string;
    nivel: string;
    fechaObjetivoSolucion: string | null;
  }[];
  preventivos: { id: string; numero: string; fechaProgramada: string; estado: string; equipo: string }[];
};

function diaCorto(fecha: string): string {
  const texto = new Date(fecha).toLocaleDateString('es-CO', { weekday: 'short', day: 'numeric', month: 'short' });
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

export function InicioTecnico() {
  const navigate = useNavigate();
  const { sedeId, empresaCod } = useEmpresaActiva();
  const partes = [
    sedeId ? `sede=${encodeURIComponent(sedeId)}` : '',
    empresaCod ? `empresa=${encodeURIComponent(empresaCod)}` : '',
  ].filter(Boolean);
  const panel = usePanel<PanelTecnico>(
    `/api/panel/mio${partes.length ? `?${partes.join('&')}` : ''}`,
    'No se pudo cargar tu resumen.',
  );
  if (!panel) return null;

  return (
    <>
      <FilaKpis
        kpis={[
          {
            clave: 'asignados',
            etiqueta: 'Asignados a mí',
            valor: panel.asignados,
            tono: 'teal',
            icono: <ThunderboltOutlined />,
            alTocar: () => navigate('/tickets?ver=asignados'),
          },
          {
            clave: 'vencidos',
            etiqueta: 'Vencidos',
            valor: panel.vencidos,
            tono: panel.vencidos > 0 ? 'rojo' : 'verde',
            icono: <WarningOutlined />,
            alTocar: () => navigate('/tickets?ver=asignados-vencidos'),
          },
          {
            clave: 'porVencer',
            etiqueta: 'Vencen en 24 horas',
            valor: panel.porVencer,
            tono: panel.porVencer > 0 ? 'ambar' : 'verde',
            icono: <ClockCircleOutlined />,
            alTocar: () => navigate('/tickets?ver=asignados-por-vencer'),
          },
          {
            clave: 'actas',
            etiqueta: 'Actas por firmar',
            valor: panel.actasPorFirmar,
            tono: 'azul',
            icono: <FileProtectOutlined />,
            alTocar: () => navigate('/actas?ver=por-firmar'),
          },
        ]}
      />

      <div className="panel-rejilla">
        <article className="panel-tarjeta">
          <div className="panel-titulo">
            <h2>Qué atender primero</h2>
            <Link to="/tickets?ver=asignados">Ver bandeja</Link>
          </div>
          {panel.paraAtender.length === 0 ? (
            <p className="vacio-suave">No tienes casos asignados.</p>
          ) : (
            <ul className="lista-casos">
              {panel.paraAtender.map((caso) => (
                <li key={caso.id}>
                  <Link className="caso-fila" to={`/tickets/${caso.id}`}>
                    <span className={claseNivel(caso.nivel)}>{caso.nivel}</span>
                    <span className="caso-texto">
                      <strong>{caso.numero}</strong> · {caso.titulo}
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
            <h2>Mantenimiento preventivo</h2>
            <Link to="/preventivo">Ver calendario</Link>
          </div>
          {panel.preventivos.length === 0 ? (
            <p className="vacio-suave">No tienes mantenimientos en los próximos 7 días.</p>
          ) : (
            <ul className="lista-casos">
              {panel.preventivos.map((orden) => (
                <li key={orden.id}>
                  <Link className="caso-fila" to={`/preventivo/ordenes/${orden.id}`}>
                    <span className="caso-icono" aria-hidden="true">
                      <CalendarOutlined />
                    </span>
                    <span className="caso-texto">
                      <strong>{orden.equipo}</strong>
                    </span>
                    <span
                      className={`caso-estado${new Date(orden.fechaProgramada).getTime() < Date.now() ? ' ans-vencido' : ''}`}
                    >
                      {diaCorto(orden.fechaProgramada)}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </article>
      </div>
    </>
  );
}
