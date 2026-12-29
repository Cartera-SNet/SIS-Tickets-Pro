import { ClockCircleOutlined } from '@ant-design/icons';
import { Button, Modal } from 'antd';
import { useState } from 'react';
import { ErrorHttp, api } from '../api/http';
import { useAlerta } from '../ui/alerta';
import { useToasts } from '../ui/Toasts';

export type EstadoAprobacion = 'PENDIENTE' | 'APROBADO' | 'RECHAZADO';
export type PersonaPorAprobar = { id: string; nombre: string; correo?: string | null; empresa?: string | null };

/** Aviso arriba de la lista y ventana para aprobar o rechazar a quien entró por primera vez con Google. */
export function useAprobacionIngreso(ruta: (id: string) => string, alTerminar: () => void) {
  const alertar = useAlerta();
  const { mostrar } = useToasts();
  const [persona, setPersona] = useState<PersonaPorAprobar | null>(null);
  const [ocupado, setOcupado] = useState(false);

  async function decidir(estado: 'APROBADO' | 'RECHAZADO') {
    if (!persona) return;
    setOcupado(true);
    try {
      await api(ruta(persona.id), { method: 'POST', body: { estado } });
      mostrar({
        titulo: estado === 'APROBADO' ? 'Ingreso aprobado.' : 'Ingreso rechazado.',
        cuerpo: persona.nombre,
        silent: true,
      });
      setPersona(null);
      alTerminar();
    } catch (fallo) {
      alertar(fallo instanceof ErrorHttp ? fallo.message : 'No se pudo guardar.');
    } finally {
      setOcupado(false);
    }
  }

  const modal = (
    <Modal
      open={persona !== null}
      centered
      title="Aprobar ingreso"
      onCancel={() => setPersona(null)}
      destroyOnHidden
      footer={
        <div className="aprobacion-botones">
          <Button danger disabled={ocupado} onClick={() => void decidir('RECHAZADO')}>
            Rechazar
          </Button>
          <Button type="primary" loading={ocupado} onClick={() => void decidir('APROBADO')}>
            Aprobar
          </Button>
        </div>
      }
    >
      {persona && (
        <div className="modal-form">
          <p>
            <strong>{persona.nombre}</strong>
            {persona.correo ? ` (${persona.correo})` : ''} quiere entrar
            {persona.empresa ? ` a ${persona.empresa}` : ''}.
          </p>
        </div>
      )}
    </Modal>
  );

  return { revisar: setPersona, modal };
}

export function FranjaPendientes({
  pendientes,
  alRevisar,
}: {
  pendientes: PersonaPorAprobar[];
  alRevisar: (persona: PersonaPorAprobar) => void;
}) {
  if (pendientes.length === 0) return null;
  return (
    <div className="franja-aviso franja-pendientes" role="status">
      <ClockCircleOutlined aria-hidden />
      <span>
        {pendientes.length === 1
          ? `${pendientes[0]!.nombre} espera aprobación para entrar.`
          : `${pendientes.length} personas esperan aprobación para entrar.`}
      </span>
      <Button size="small" onClick={() => alRevisar(pendientes[0]!)}>
        Revisar
      </Button>
    </div>
  );
}

export function ChipAprobacion({ estado, alRevisar }: { estado: EstadoAprobacion; alRevisar: () => void }) {
  return (
    <button
      type="button"
      className={`chip chip-boton ${estado === 'RECHAZADO' ? 'chip-peligro' : 'chip-aviso'}`}
      onClick={alRevisar}
      title="Revisar ingreso"
    >
      {estado === 'RECHAZADO' ? 'Rechazado' : 'Por aprobar'}
    </button>
  );
}
