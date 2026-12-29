import { Input, Modal } from 'antd';
import { useEffect, useState } from 'react';
import { ErrorHttp, api } from '../api/http';
import { useAvisarEnVista } from '../ui/avisar';

const MINIMO = 4;

/** Pide el motivo antes de cancelar. Lo leen el solicitante y el técnico. */
function CancelarTicketsModal({
  cantidad,
  abierto,
  ocupado,
  onVolver,
  onCancelarTickets,
}: {
  cantidad: number;
  abierto: boolean;
  ocupado: boolean;
  onVolver: () => void;
  onCancelarTickets: (motivo: string) => void;
}) {
  const [motivo, setMotivo] = useState('');
  useEffect(() => {
    if (abierto) setMotivo('');
  }, [abierto]);
  const titulo = cantidad === 1 ? 'Cancelar ticket' : `Cancelar ${cantidad} tickets`;
  return (
    <Modal
      open={abierto}
      centered
      title={titulo}
      okText={cantidad === 1 ? 'Cancelar ticket' : 'Cancelar tickets'}
      cancelText="Volver"
      okButtonProps={{ danger: true, disabled: motivo.trim().length < MINIMO }}
      confirmLoading={ocupado}
      onOk={() => onCancelarTickets(motivo.trim())}
      onCancel={onVolver}
      destroyOnHidden
    >
      <div className="modal-form">
        <label>
          <span>Motivo</span>
          <Input.TextArea
            autoFocus
            rows={3}
            maxLength={500}
            placeholder="Lo verán el solicitante y el técnico"
            value={motivo}
            onChange={(evento) => setMotivo(evento.target.value)}
          />
        </label>
      </div>
    </Modal>
  );
}

/** Junta la ventana y el envío: `pedirCancelar(ids)` abre la ventana y, con el motivo, cancela y avisa. */
export function useCancelarTickets(alTerminar: () => void) {
  const [ids, setIds] = useState<string[] | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const avisar = useAvisarEnVista();

  async function cancelar(motivo: string) {
    if (!ids) return;
    setOcupado(true);
    try {
      const { cancelados, omitidos } = await api<{ cancelados: number; omitidos: number }>('/api/tickets/cancelar', {
        method: 'POST',
        body: { ids, motivo },
      });
      const hechos = cancelados === 1 ? 'Ticket cancelado.' : `${cancelados} tickets cancelados.`;
      avisar(omitidos > 0 ? `${hechos} ${omitidos} no se cancelaron porque ya no están en curso.` : hechos);
      setIds(null);
      alTerminar();
    } catch (error) {
      avisar(error instanceof ErrorHttp ? error.message : 'No se pudo cancelar.');
    } finally {
      setOcupado(false);
    }
  }

  const ventana = (
    <CancelarTicketsModal
      abierto={ids !== null}
      cantidad={ids?.length ?? 0}
      ocupado={ocupado}
      onVolver={() => setIds(null)}
      onCancelarTickets={(motivo) => void cancelar(motivo)}
    />
  );
  return { pedirCancelar: (lista: string[]) => lista.length > 0 && setIds(lista), ventana };
}
