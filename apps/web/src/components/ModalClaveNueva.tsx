import { useState } from 'react';
import { Button, Input, Modal } from 'antd';
import { ErrorHttp, api } from '../api/http';

/** Quien entró con clave temporal debe crear la suya. No se puede cerrar hasta guardarla. */
export function ModalClaveNueva({ alGuardar }: { alGuardar: () => void }) {
  const [actual, setActual] = useState('');
  const [nueva, setNueva] = useState('');
  const [repetida, setRepetida] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState('');

  async function guardar() {
    if (!actual) return setError('Escribe la clave temporal.');
    if (nueva.length < 8) return setError('La clave nueva debe tener al menos 8 caracteres, con letras y números.');
    if (nueva !== repetida) return setError('Las dos claves nuevas no son iguales.');
    setError('');
    setOcupado(true);
    try {
      await api('/api/auth/externa/cambiar-clave', { method: 'POST', body: { actual, nueva } });
      alGuardar();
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
      width={460}
      className="modal-nombre"
      title="Crea tu clave"
    >
      <p className="modal-nombre-ayuda">Para continuar, cambia la clave temporal por una tuya.</p>
      <form
        onSubmit={(evento) => {
          evento.preventDefault();
          void guardar();
        }}
      >
        <label className="modal-nombre-campo">
          <span>Clave temporal</span>
          <Input.Password
            size="large"
            autoFocus
            autoComplete="current-password"
            value={actual}
            onChange={(evento) => setActual(evento.target.value)}
          />
        </label>
        <label className="modal-nombre-campo">
          <span>Clave nueva</span>
          <Input.Password
            size="large"
            autoComplete="new-password"
            value={nueva}
            onChange={(evento) => setNueva(evento.target.value)}
          />
        </label>
        <label className="modal-nombre-campo">
          <span>Repite la clave nueva</span>
          <Input.Password
            size="large"
            autoComplete="new-password"
            value={repetida}
            onChange={(evento) => setRepetida(evento.target.value)}
          />
        </label>
        {error && <p className="modal-nombre-error">{error}</p>}
        <Button type="primary" size="large" htmlType="submit" block loading={ocupado}>
          Guardar y continuar
        </Button>
      </form>
    </Modal>
  );
}
