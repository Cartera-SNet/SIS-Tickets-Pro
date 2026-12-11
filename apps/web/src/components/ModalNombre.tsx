import { useState } from 'react';
import { Button, Input, Modal } from 'antd';
import { ErrorHttp, api } from '../api/http';
import { esNombrePersonaValido, normalizarNombre } from '../lib/nombre';

type Props = {
  nombresIniciales?: string | null;
  apellidosIniciales?: string | null;
  /** Se llama con el nombre ya guardado (con mayúsculas bien puestas). */
  alGuardar: (datos: { nombre: string; nombres: string; apellidos: string }) => void;
};

/** Primer ingreso: pide nombres y apellidos. No se puede cerrar hasta guardar. */
export function ModalNombre({ nombresIniciales, apellidosIniciales, alGuardar }: Props) {
  const [nombres, setNombres] = useState(nombresIniciales ?? '');
  const [apellidos, setApellidos] = useState(apellidosIniciales ?? '');
  const [tocado, setTocado] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState('');

  const nombresOk = esNombrePersonaValido(nombres);
  const apellidosOk = esNombrePersonaValido(apellidos);
  const vistaPrevia = nombresOk && apellidosOk ? normalizarNombre(`${nombres} ${apellidos}`) : '';

  async function guardar() {
    setTocado(true);
    setError('');
    if (!nombresOk || !apellidosOk) {
      return;
    }
    setOcupado(true);
    try {
      const guardado = await api<{ nombre: string; nombres: string; apellidos: string }>('/api/auth/nombre', {
        method: 'POST',
        body: { nombres, apellidos },
      });
      alGuardar(guardado);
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
      title="Asignar nombre"
    >
      <p className="modal-nombre-ayuda">Para continuar, escribe tu nombre y apellido.</p>
      <form
        onSubmit={(evento) => {
          evento.preventDefault();
          void guardar();
        }}
      >
        <label className="modal-nombre-campo">
          <span>Nombres</span>
          <Input
            size="large"
            value={nombres}
            maxLength={80}
            autoFocus
            autoComplete="given-name"
            placeholder="Digita tu nombre(s)"
            status={tocado && !nombresOk ? 'error' : undefined}
            onChange={(evento) => setNombres(evento.target.value)}
          />
          {tocado && !nombresOk && <em>Escribe tu nombre.</em>}
        </label>
        <label className="modal-nombre-campo">
          <span>Apellidos</span>
          <Input
            size="large"
            value={apellidos}
            maxLength={80}
            autoComplete="family-name"
            placeholder="Digita tu apellido(s)"
            status={tocado && !apellidosOk ? 'error' : undefined}
            onChange={(evento) => setApellidos(evento.target.value)}
          />
          {tocado && !apellidosOk && <em>Escribe tu apellido.</em>}
        </label>
        {vistaPrevia && (
          <p className="modal-nombre-vista">
            Así aparecerás: <strong>{vistaPrevia}</strong>
          </p>
        )}
        {error && <p className="modal-nombre-error">{error}</p>}
        <Button type="primary" size="large" htmlType="submit" block loading={ocupado}>
          Guardar y continuar
        </Button>
      </form>
    </Modal>
  );
}
