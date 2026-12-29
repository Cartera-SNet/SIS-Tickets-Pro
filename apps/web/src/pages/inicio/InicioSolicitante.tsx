import { CheckCircleOutlined, FileTextOutlined } from '@ant-design/icons';
import { Link, useNavigate } from 'react-router-dom';
import { quienAtiende } from '../../ui/asis';
import { claseNivel, etiquetaEstado } from '../../ui/etiquetas';
import { FilaKpis } from './Kpi';
import { usePanel } from './usePanel';

type PanelSolicitante = {
  rol: 'SOLICITANTE';
  abiertos: number;
  esperanConfirmacion: number;
  recientes: {
    id: string;
    numero: string;
    titulo: string;
    estado: string;
    nivel: string;
    responsableNombre: string | null;
    asisEstado?: string | null;
  }[];
};

const ESPERA_CONFIRMACION = new Set(['VALIDACION', 'RESUELTO']);

export function InicioSolicitante() {
  const navigate = useNavigate();
  const panel = usePanel<PanelSolicitante>('/api/panel/mio', 'No se pudo cargar tu resumen.');
  if (!panel) return null;

  return (
    <>
      <FilaKpis
        kpis={[
          {
            clave: 'abiertos',
            etiqueta: 'Mis tickets abiertos',
            valor: panel.abiertos,
            tono: 'teal',
            icono: <FileTextOutlined />,
            alTocar: () => navigate('/tickets?ver=abiertos'),
          },
          {
            clave: 'confirmar',
            etiqueta: 'Esperan tu confirmación',
            valor: panel.esperanConfirmacion,
            tono: panel.esperanConfirmacion > 0 ? 'ambar' : 'verde',
            icono: <CheckCircleOutlined />,
            alTocar: () => navigate('/tickets?ver=confirmar'),
          },
        ]}
      />

      <article className="panel-tarjeta">
        <div className="panel-titulo">
          <h2>Mis tickets recientes</h2>
          <Link to="/tickets">Ver todos</Link>
        </div>
        {panel.recientes.length === 0 ? (
          <p className="vacio-suave">Todavía no has creado tickets.</p>
        ) : (
          <ul className="lista-casos">
            {panel.recientes.map((caso) => (
              <li key={caso.id}>
                <Link className="caso-fila" to={`/tickets/${caso.id}`}>
                  <span className={claseNivel(caso.nivel)}>{caso.nivel}</span>
                  <span className="caso-texto">
                    <strong>{caso.numero}</strong> · {caso.titulo}
                  </span>
                  <span
                    className={ESPERA_CONFIRMACION.has(caso.estado) ? 'caso-estado caso-estado-aviso' : 'caso-estado'}
                  >
                    {ESPERA_CONFIRMACION.has(caso.estado)
                      ? 'Confirma la solución'
                      : `${etiquetaEstado(caso.estado)} · ${quienAtiende({ responsable: caso.responsableNombre, asisEstado: caso.asisEstado })}`}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </article>
    </>
  );
}
