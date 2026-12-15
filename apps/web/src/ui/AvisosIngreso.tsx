import { BellFilled } from '@ant-design/icons';
import { Button, Modal } from 'antd';
import { useEffect } from 'react';
import { hace } from './hace';
import { tocarTimbreNotificacion } from './timbre';

export type AvisoPendiente = { id: string; titulo: string; cuerpo: string; fecha?: string; evento?: string };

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
      maskClosable={false}
      width={480}
      zIndex={1200}
      className="modal-aviso modal-avisos-ingreso"
      onCancel={alCerrar}
      title={
        <span className="modal-aviso-titulo">
          <BellFilled aria-hidden="true" /> Tienes {avisos.length} notificaciones
        </span>
      }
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
      <ul className="avisos-ingreso-lista" role="list">
        {avisos.map((aviso) => (
          <li key={aviso.id}>
            <button type="button" className="avisos-ingreso-fila" onClick={() => alAbrir(aviso)}>
              <span className="aviso-punto" aria-hidden="true" />
              <span className="avisos-ingreso-texto">
                <strong>{aviso.titulo}</strong>
                <small>{aviso.cuerpo}</small>
              </span>
              <time>{hace(aviso.fecha)}</time>
            </button>
          </li>
        ))}
      </ul>
    </Modal>
  );
}
