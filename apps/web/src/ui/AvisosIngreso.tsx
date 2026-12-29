import { BellFilled } from '@ant-design/icons';
import { Button, Modal } from 'antd';
import { useEffect } from 'react';
import { describirAviso } from './aviso-tipo';
import { hace } from './hace';
import { ICONOS_AVISO } from './iconos-aviso';
import { tocarTimbreNotificacion } from './timbre';

export type AvisoPendiente = { id: string; titulo: string; cuerpo: string; fecha?: string; evento?: string; enlace?: string | null };

type Props = {
  avisos: AvisoPendiente[];
  /** Abre el aviso (y lo marca como leído). */
  alAbrir: (aviso: AvisoPendiente) => void;
  alMarcarTodas: () => void;
  /** Cierra sin marcar: los avisos siguen sin leer. */
  alCerrar: () => void;
  alVerTodas: () => void;
};

/** Al ingresar con varios avisos sin leer, salen juntos en una sola ventana. */
export function AvisosIngreso({ avisos, alAbrir, alMarcarTodas, alCerrar, alVerTodas }: Props) {
  useEffect(() => {
    tocarTimbreNotificacion();
  }, []);

  return (
    <Modal
      open
      centered
      closable={false}
      maskClosable={false}
      width={480}
      zIndex={1200}
      className="modal-aviso modal-avisos-ingreso"
      onCancel={alCerrar}
      title={null}
      footer={
        <div className="modal-aviso-pie">
          <Button type="link" onClick={alMarcarTodas}>
            Marcar todas como leídas
          </Button>
          <span>
            <Button onClick={alCerrar}>Cerrar</Button>
            <Button type="primary" onClick={alVerTodas}>
              Ver todas
            </Button>
          </span>
        </div>
      }
    >
      <div className="aviso-tono-azul avisos-ingreso-cabecera">
        <span className="aviso-icono" aria-hidden="true">
          <BellFilled />
        </span>
        <h3>{avisos.length === 1 ? 'Tienes 1 aviso nuevo' : `Tienes ${avisos.length} avisos nuevos`}</h3>
        <p>Toca uno para abrirlo</p>
      </div>
      <ul className="avisos-ingreso-lista" role="list">
        {avisos.map((aviso) => {
          const d = describirAviso(aviso);
          const detalle = [d.asunto, ...d.filas.map((fila) => fila.valor)].filter(Boolean).join(' · ');
          return (
            <li key={aviso.id}>
              <button
                type="button"
                className={`avisos-ingreso-fila aviso-tono-${d.tono}`}
                onClick={() => alAbrir(aviso)}
              >
                <span className="aviso-icono-chico" aria-hidden="true">
                  {ICONOS_AVISO[d.tipo]}
                </span>
                <span className="avisos-ingreso-texto">
                  <strong>{d.encabezado}</strong>
                  <small>
                    {d.numero ? <b className="aviso-numero">{d.numero}</b> : null}
                    {detalle}
                  </small>
                </span>
                <time>{hace(aviso.fecha)}</time>
              </button>
            </li>
          );
        })}
      </ul>
    </Modal>
  );
}
