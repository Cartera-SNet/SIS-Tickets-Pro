import { Spin } from 'antd';

/** Aviso de «cargando» igual en todas las pantallas. */
export function Cargando({ texto = 'Cargando…' }: { texto?: string }) {
  return (
    <div className="cargando" role="status" aria-live="polite">
      <Spin size="small" />
      <span>{texto}</span>
    </div>
  );
}

/** Mientras llega la información se muestra «Cargando»; si falló, el motivo. */
export function CargandoOError({ error, texto }: { error?: string | null; texto?: string }) {
  return error ? <p className="vacio-suave">{error}</p> : <Cargando texto={texto} />;
}
