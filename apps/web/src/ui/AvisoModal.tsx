import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button, Modal } from 'antd';
import { describirAviso } from './aviso-tipo';
import { ICONOS_AVISO } from './iconos-aviso';
import { tocarTimbreNotificacion } from './timbre';

export type AvisoEnModal = {
  id?: string;
  /** Identificador del tipo de aviso (por ejemplo «asignado:…»): define el icono y el título claro. */
  evento?: string;
  titulo: string;
  cuerpo?: string;
  /** Ruta que abre el botón «Abrir». */
  href?: string;
  /** Texto del botón principal (por defecto «Abrir»). */
  accion?: string;
  /** Se llama al tocar el botón principal (por ejemplo, para marcar el aviso como leído). */
  alAbrir?: () => void;
};

type Ctx = { notificar: (aviso: AvisoEnModal) => void };

const Contexto = createContext<Ctx | null>(null);

/** Ventana en la que un aviso igual se considera repetido. */
const VENTANA_REPETIDO_MS = 6000;

/**
 * Cada aviso nuevo sale al instante en el centro de la pantalla, con timbre.
 * Si llegan varios a la vez, quedan en fila: se atienden de uno en uno.
 */
export function AvisoModalProvider({ children }: { children: ReactNode }) {
  const [cola, setCola] = useState<(AvisoEnModal & { clave: string })[]>([]);
  const vistos = useRef(new Map<string, number>());
  const navigate = useNavigate();

  const notificar = useCallback((aviso: AvisoEnModal) => {
    const ahora = Date.now();
    const clave = aviso.id ?? `${aviso.titulo}|${aviso.cuerpo ?? ''}|${aviso.href ?? ''}`;
    const antes = vistos.current.get(clave);
    if (antes !== undefined && ahora - antes < VENTANA_REPETIDO_MS) {
      return;
    }
    vistos.current.set(clave, ahora);
    for (const [otra, cuando] of vistos.current) {
      if (ahora - cuando > 60_000) {
        vistos.current.delete(otra);
      }
    }
    setCola((actual) => [...actual, { ...aviso, clave: `${clave}-${ahora}` }]);
    tocarTimbreNotificacion();
  }, []);

  const valor = useMemo(() => ({ notificar }), [notificar]);
  const actual = cola[0];
  const descrito = actual ? describirAviso(actual) : null;

  function cerrarActual() {
    setCola((fila) => fila.slice(1));
  }

  return (
    <Contexto.Provider value={valor}>
      {children}
      <Modal
        open={Boolean(actual)}
        centered
        closable={false}
        maskClosable={false}
        width={440}
        className="modal-aviso"
        zIndex={1200}
        onCancel={cerrarActual}
        title={null}
        footer={
          <div className="modal-aviso-pie">
            {cola.length > 1 ? (
              <Button type="link" onClick={() => setCola([])}>
                Cerrar todas
              </Button>
            ) : null}
            <span>
              <Button onClick={cerrarActual}>Cerrar</Button>
              {actual?.href ? (
                <Button
                  type="primary"
                  onClick={() => {
                    const destino = actual.href!;
                    actual.alAbrir?.();
                    cerrarActual();
                    navigate(destino);
                  }}
                >
                  {descrito && descrito.tipo !== 'general' ? descrito.accion : (actual.accion ?? 'Abrir')}
                </Button>
              ) : null}
            </span>
          </div>
        }
      >
        {actual && descrito ? (
          <div className={`modal-aviso-cuerpo aviso-tono-${descrito.tono}`} role="alert" aria-live="assertive">
            <div className="aviso-hero">
              <span className="aviso-icono" aria-hidden="true">
                {ICONOS_AVISO[descrito.tipo]}
              </span>
              <span className="aviso-etiqueta">{descrito.etiqueta}</span>
              <h3>{descrito.encabezado}</h3>
              {cola.length > 1 ? <em>{cola.length - 1} más en espera</em> : null}
            </div>
            {descrito.numero || descrito.asunto || descrito.filas.length ? (
              <div className="aviso-detalle">
                {descrito.numero ? <span className="aviso-numero">{descrito.numero}</span> : null}
                {descrito.asunto ? <strong>{descrito.asunto}</strong> : null}
                {descrito.filas.map((fila) => (
                  <p key={fila.etiqueta}>
                    <span>{fila.etiqueta}</span>
                    {fila.valor}
                  </p>
                ))}
              </div>
            ) : null}
            {descrito.pista ? <p className="aviso-pista">{descrito.pista}</p> : null}
          </div>
        ) : null}
      </Modal>
    </Contexto.Provider>
  );
}

export function useAvisoModal(): Ctx {
  const ctx = useContext(Contexto);
  if (!ctx) {
    throw new Error('useAvisoModal requiere AvisoModalProvider');
  }
  return ctx;
}
