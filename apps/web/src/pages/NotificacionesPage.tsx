import { Button } from 'antd';
import { useEffect, useMemo, useState } from 'react';
import { useAlerta } from '../ui/alerta';
import { useNavigate } from 'react-router-dom';
import { ErrorHttp, api } from '../api/http';
import { useTiempoReal } from '../api/tiempo-real';
import { enlaceDeNotificacion, etiquetaDeEnlace } from '../ui/notificacion-enlace';
import { hace } from '../ui/hace';
import { PantallaVacia } from '../components/PantallaVacia';

type Aviso = {
  id: string;
  titulo: string;
  cuerpo: string;
  fecha: string;
  evento?: string;
  enlace?: string | null;
  entregas?: { canal: string; estado: string }[];
};

export function NotificacionesPage() {
  const navigate = useNavigate();
  const { on, conectado } = useTiempoReal();
  const [avisos, setAvisos] = useState<Aviso[]>([]);
  const alertar = useAlerta();
  const [filtro, setFiltro] = useState<'todas' | 'sin-leer'>('sin-leer');
  const enVivo = conectado;

  function cargar() {
    api<Aviso[]>('/api/notificaciones')
      .then(setAvisos)
      .catch((fallo: unknown) =>
        alertar(fallo instanceof ErrorHttp ? fallo.message : 'No se cargaron los avisos.', 'error'),
      );
  }

  useEffect(() => {
    cargar();
    const offPendientes = on('pendientes', (() => cargar()) as (...args: never[]) => void);
    const offNotificacion = on('notificacion', (() => cargar()) as (...args: never[]) => void);
    return () => {
      offPendientes();
      offNotificacion();
    };
  }, [on]);

  async function marcar(id: string) {
    await api(`/api/notificaciones/${id}/leida`, { method: 'POST' });
    cargar();
  }

  async function marcarTodas() {
    await api('/api/notificaciones/leidas-todas', { method: 'POST' });
    cargar();
  }

  async function abrirAviso(aviso: Aviso) {
    const destino = enlaceDeNotificacion(aviso);
    const leida = (aviso.entregas ?? []).some((e) => e.canal === 'WEB' && e.estado === 'LEIDO');
    if (!leida) {
      await marcar(aviso.id).catch(() => undefined);
    }
    if (destino) {
      navigate(destino);
    }
  }

  const visibles = useMemo(() => {
    if (filtro === 'todas') return avisos;
    return avisos.filter((aviso) => !(aviso.entregas ?? []).some((e) => e.canal === 'WEB' && e.estado === 'LEIDO'));
  }, [avisos, filtro]);

  const sinLeer = avisos.filter(
    (aviso) => !(aviso.entregas ?? []).some((e) => e.canal === 'WEB' && e.estado === 'LEIDO'),
  ).length;

  return (
    <section>
      <div className="pagina-cabecera">
        <div>
          <h1>Notificaciones</h1>
          <p>
            {sinLeer} sin leer · {enVivo ? 'llegan en vivo sin recargar la página' : 'reconectando…'}
          </p>
        </div>
        <Button onClick={() => void marcarTodas()} disabled={sinLeer === 0}>
          Marcar todas como leídas
        </Button>
      </div>

      <div className="pestanas">
        <Button type={filtro === 'sin-leer' ? 'primary' : 'default'} onClick={() => setFiltro('sin-leer')}>
          Sin leer{sinLeer > 0 ? ` (${sinLeer})` : ''}
        </Button>
        <Button type={filtro === 'todas' ? 'primary' : 'default'} onClick={() => setFiltro('todas')}>
          Todas
        </Button>
      </div>

      <article className="tabla-caja">
        {visibles.length === 0 && (
          <PantallaVacia titulo={filtro === 'sin-leer' ? 'No tienes avisos sin leer.' : 'No tienes avisos.'} />
        )}
        <div className="lista-avisos">
          {visibles.map((aviso) => {
            const leida = (aviso.entregas ?? []).some((e) => e.canal === 'WEB' && e.estado === 'LEIDO');
            const destino = enlaceDeNotificacion(aviso);
            return (
              <button
                key={aviso.id}
                type="button"
                className={`aviso-fila aviso-fila-boton${leida ? '' : ' sin-leer'}`}
                onClick={() => void abrirAviso(aviso)}
              >
                <span className="aviso-punto" aria-hidden="true" />
                <div className="aviso-cuerpo">
                  <strong>{aviso.titulo}</strong>
                  <p>{aviso.cuerpo}</p>
                  {destino ? <small className="aviso-destino">{etiquetaDeEnlace(destino)}</small> : null}
                </div>
                <span className="aviso-fecha">{hace(aviso.fecha)}</span>
                {!leida && (
                  <span
                    className="aviso-marcar"
                    role="button"
                    tabIndex={0}
                    onClick={(evento) => {
                      evento.stopPropagation();
                      void marcar(aviso.id);
                    }}
                    onKeyDown={(evento) => {
                      if (evento.key === 'Enter') {
                        evento.stopPropagation();
                        void marcar(aviso.id);
                      }
                    }}
                  >
                    Marcar leída
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </article>
    </section>
  );
}
