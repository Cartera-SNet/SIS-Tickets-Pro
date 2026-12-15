import type { ReactNode } from 'react';

export type Tono = 'teal' | 'morado' | 'ambar' | 'azul' | 'verde' | 'rojo';

export type DatosKpi = {
  clave: string;
  etiqueta: string;
  valor: string | number;
  tono: Tono;
  icono: ReactNode;
  /** Si se indica, la tarjeta es un botón que lleva a la lista de esos casos. */
  alTocar?: () => void;
};

export function Kpi({ kpi }: { kpi: DatosKpi }) {
  const contenido = (
    <div className="kpi-cabeza">
      <span className="kpi-icono-circulo" aria-hidden="true">
        {kpi.icono}
      </span>
      <div className="kpi-texto">
        <strong>{kpi.valor}</strong>
        <span>{kpi.etiqueta}</span>
      </div>
    </div>
  );
  if (kpi.alTocar) {
    return (
      <button type="button" className={`kpi kpi-icono kpi-boton ${kpi.tono}`} onClick={kpi.alTocar}>
        {contenido}
      </button>
    );
  }
  return <article className={`kpi kpi-icono ${kpi.tono}`}>{contenido}</article>;
}

export function FilaKpis({ kpis }: { kpis: DatosKpi[] }) {
  return (
    <div className="kpis">
      {kpis.map((kpi) => (
        <Kpi key={kpi.clave} kpi={kpi} />
      ))}
    </div>
  );
}
