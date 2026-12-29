import { Button } from 'antd';
import { useNavigate, useOutletContext } from 'react-router-dom';
import { type Sesion } from '../api/http';
import { useEmpresaActiva } from '../ui/empresa-activa';
import { InicioAdmin } from './inicio/InicioAdmin';
import { InicioSolicitante } from './inicio/InicioSolicitante';
import { InicioTecnico } from './inicio/InicioTecnico';

/** Evento que escucha el diseño para abrir el chat de ASIS desde cualquier pantalla. */
export const EVENTO_ABRIR_ASIS = 'sis:abrir-asis';

const SUBTITULO: Record<string, string> = {
  SOLICITANTE: 'Así van tus casos.',
  TECNICO: 'Esto es lo que tienes por atender.',
  ADMINISTRADOR: 'Así va la mesa de ayuda hoy.',
};

function primerNombre(sesion: Sesion): string {
  const base = sesion.nombres?.trim() || sesion.nombre;
  return base.split(/\s+/)[0] ?? base;
}

export function InicioPage() {
  const sesion = useOutletContext<Sesion | null>();
  const navigate = useNavigate();
  const { sedeId: sede } = useEmpresaActiva();

  if (!sesion) return null;

  const puedeCrear = sesion.permisos.includes('tickets.crear');
  const puedeAsignar = sesion.permisos.includes('tickets.asignar');
  const puedeReportes = sesion.permisos.includes('reportes.globales');

  return (
    <section className="inicio-compacto">
      <div className="hero-panel">
        <div>
          <p className="hero-eyebrow">SIS · Mesa de ayuda TI</p>
          <h1>Hola, {primerNombre(sesion)}</h1>
          <p>{SUBTITULO[sesion.rol] ?? ''}</p>
        </div>
        <div className="hero-acciones">
          {puedeAsignar && <Button onClick={() => navigate('/tickets/asignacion')}>Asignar tickets</Button>}
          {puedeReportes && <Button onClick={() => navigate('/reportes')}>Ver reportes</Button>}
          {puedeCrear && (
            <Button type="primary" onClick={() => navigate('/tickets/nuevo')}>
              Nuevo ticket
            </Button>
          )}
          {sesion.rol === 'TECNICO' && (
            <Button type="primary" onClick={() => navigate('/tickets')}>
              Ir a tickets
            </Button>
          )}
        </div>
      </div>

      {sesion.rol === 'ADMINISTRADOR' ? (
        <InicioAdmin sede={sede} externa={Boolean(sesion.externa)} />
      ) : sesion.rol === 'TECNICO' ? (
        <InicioTecnico />
      ) : (
        <InicioSolicitante />
      )}
    </section>
  );
}
