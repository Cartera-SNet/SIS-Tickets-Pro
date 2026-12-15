import { Button, Input, Modal } from 'antd';
import { useState } from 'react';
import { ErrorHttp, api } from '../api/http';
import { enMayusculas } from '../ui/asis';

export type TicketSinTitulo = { id: string; numero: string; descripcion: string };

type Props = {
  tickets: TicketSinTitulo[];
  /** Se llama cuando un ticket ya quedó con título. */
  alGuardar: (id: string) => void;
};

/** A quien tiene tickets sin título se le pide uno, de a uno. No se puede cerrar hasta terminar. */
export function ModalTitulos({ tickets, alGuardar }: Props) {
  const actual = tickets[0];
  const [titulo, setTitulo] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState('');

  if (!actual) return null;
  const listo = titulo.trim().length >= 4;

  async function guardar() {
    if (!listo || ocupado || !actual) return;
    setOcupado(true);
    setError('');
    try {
      await api(`/api/tickets/${actual.id}/titulo`, { method: 'POST', body: { titulo: titulo.trim() } });
      setTitulo('');
      alGuardar(actual.id);
    } catch (fallo) {
      setError(fallo instanceof ErrorHttp ? fallo.message : 'No se pudo guardar. Intenta de nuevo.');
    } finally {
      setOcupado(false);
    }
  }

  return (
    <Modal
      open
      centered
      closable={false}
      maskClosable={false}
      keyboard={false}
      footer={null}
      width={440}
      zIndex={1250}
      className="modal-titulo"
      title={
        <span className="modal-titulo-cabeza">
          Añade un título a tu ticket
          {tickets.length > 1 ? <em>{tickets.length} pendientes</em> : null}
        </span>
      }
    >
      <p className="modal-titulo-caso">
        <strong>{actual.numero}</strong>
        <span>{actual.descripcion}</span>
      </p>
      <form
        onSubmit={(evento) => {
          evento.preventDefault();
          void guardar();
        }}
      >
        <Input
          size="large"
          autoFocus
          maxLength={60}
          value={titulo}
          placeholder="Título corto"
          className="campo-mayusculas"
          onChange={(evento) => setTitulo(enMayusculas(evento.target.value))}
        />
        {error && <p className="modal-nombre-error">{error}</p>}
        <Button type="primary" size="large" htmlType="submit" block disabled={!listo} loading={ocupado}>
          Guardar
        </Button>
      </form>
    </Modal>
  );
}
