import { CloseOutlined } from '@ant-design/icons';
import { useEffect, useState } from 'react';
import { IconoAsistente } from './IconoAsistente';

const CLAVE = 'sis-saludo-asistente';

function yaSaludo(): boolean {
  try {
    return window.sessionStorage.getItem(CLAVE) === '1';
  } catch {
    return false;
  }
}

function marcarSaludo() {
  try {
    window.sessionStorage.setItem(CLAVE, '1');
  } catch {
    /* sin almacenamiento: saluda de nuevo la próxima vez, no pasa nada */
  }
}

/**
 * Mensaje de bienvenida junto al botón del asistente, sin abrir el chat.
 * Sale una vez por sesión, unos segundos después de entrar, y se esconde solo.
 */
export function SaludoAsistente({ permitido, onAbrir }: { permitido: boolean; onAbrir: () => void }) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (!permitido || yaSaludo()) {
      return undefined;
    }
    const espera = window.setTimeout(() => {
      setVisible(true);
      marcarSaludo();
    }, 1800);
    return () => window.clearTimeout(espera);
  }, [permitido]);

  useEffect(() => {
    if (!visible) return undefined;
    const apagar = window.setTimeout(() => setVisible(false), 14000);
    return () => window.clearTimeout(apagar);
  }, [visible]);

  if (!visible || !permitido) {
    return null;
  }

  return (
    <div className="saludo-asistente" role="status">
      <button
        type="button"
        className="saludo-asistente-texto"
        onClick={() => {
          setVisible(false);
          onAbrir();
        }}
      >
        <span className="saludo-asistente-cara">
          <IconoAsistente tamano={26} />
        </span>
        <span>
          Hola, soy <strong>ASIS</strong>, tu asistente de TI.
          <br />
          ¿En qué te puedo ayudar?
        </span>
      </button>
      <button type="button" className="saludo-asistente-cerrar" aria-label="Cerrar" onClick={() => setVisible(false)}>
        <CloseOutlined />
      </button>
    </div>
  );
}
