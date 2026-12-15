import { Input, Modal } from 'antd';
import { useEffect, useState } from 'react';
import { ErrorHttp, api } from '../api/http';
import { useAvisarEnVista } from '../ui/avisar';

/** Pide escribir «Confirmar» antes de borrar tickets. El texto se valida también en el servidor. */
export function BorrarTicketsModal({
  cantidad,
  abierto,
  ocupado,
  onCancelar,
  onBorrar,
}: {
  cantidad: number;
  abierto: boolean;
  ocupado: boolean;
  onCancelar: () => void;
  onBorrar: (confirmacion: string) => void;
}) {
  const [texto, setTexto] = useState('');
  useEffect(() => {
    if (abierto) setTexto('');
  }, [abierto]);
  const listo = texto.trim().toLowerCase() === 'confirmar';
  return (
    <Modal
      open={abierto}
      centered
      title={cantidad === 1 ? 'Borrar ticket' : 'Borrar tickets'}
      okText="Borrar"
      cancelText="Cancelar"
      okButtonProps={{ danger: true, disabled: !listo }}
      confirmLoading={ocupado}
      onOk={() => onBorrar(texto.trim())}
      onCancel={onCancelar}
      destroyOnHidden
    >
      <div className="modal-form">
        <p>{cantidad === 1 ? 'Vas a borrar 1 ticket.' : `Vas a borrar ${cantidad} tickets.`}</p>
        <label>
          <span>Escribe Confirmar para continuar</span>
          <Input
            autoFocus
            autoComplete="off"
            maxLength={20}
            value={texto}
            onChange={(evento) => setTexto(evento.target.value)}
            onPressEnter={() => {
              if (listo && !ocupado) onBorrar(texto.trim());
            }}
          />
        </label>
      </div>
    </Modal>
  );
}

/** Junta la ventana y el envío: `pedirBorrar(ids)` abre la ventana y, al confirmar, borra y avisa. */
export function useBorrarTickets(alTerminar: () => void) {
  const [ids, setIds] = useState<string[] | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const avisar = useAvisarEnVista();

  async function borrar(confirmacion: string) {
    if (!ids) return;
    setOcupado(true);
    try {
      const respuesta = await api<{ borrados: number }>('/api/tickets/borrar', {
        method: 'POST',
        body: { ids, confirmacion },
      });
      avisar(respuesta.borrados === 1 ? 'Ticket borrado.' : `${respuesta.borrados} tickets borrados.`);
      setIds(null);
      alTerminar();
    } catch (error) {
      avisar(error instanceof ErrorHttp ? error.message : 'No se pudo borrar.');
    } finally {
      setOcupado(false);
    }
  }

  const ventana = (
    <BorrarTicketsModal
      abierto={ids !== null}
      cantidad={ids?.length ?? 0}
      ocupado={ocupado}
      onCancelar={() => setIds(null)}
      onBorrar={(confirmacion) => void borrar(confirmacion)}
    />
  );
  return { pedirBorrar: (lista: string[]) => lista.length > 0 && setIds(lista), ventana };
}
