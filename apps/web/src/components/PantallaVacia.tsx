import { InboxOutlined } from '@ant-design/icons';
import { Button } from 'antd';
import type { ReactNode } from 'react';

/** Pantalla sin datos: ícono, una frase corta y, si hay algo que hacer, un botón. */
export function PantallaVacia({
  titulo,
  texto,
  icono,
  accion,
}: {
  titulo: string;
  texto?: string;
  icono?: ReactNode;
  accion?: { texto: string; alPulsar: () => void };
}) {
  return (
    <div className="pantalla-vacia" role="status">
      <span className="pantalla-vacia-icono" aria-hidden="true">
        {icono ?? <InboxOutlined />}
      </span>
      <strong>{titulo}</strong>
      {texto ? <p>{texto}</p> : null}
      {accion ? (
        <Button type="primary" onClick={accion.alPulsar}>
          {accion.texto}
        </Button>
      ) : null}
    </div>
  );
}
