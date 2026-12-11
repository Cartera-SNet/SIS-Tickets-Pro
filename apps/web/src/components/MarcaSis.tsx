type Props = {
  variante?: 'completa' | 'compacta' | 'icono';
  lema?: string;
  className?: string;
  /** 'color': barra lateral (letras blancas). 'claro': sobre una caja blanca (letras negras). */
  sobre?: 'color' | 'claro';
};

export function MarcaSis({ variante = 'compacta', lema, className = '', sobre = 'color' }: Props) {
  const logo = sobre === 'claro' ? '/sis-logo.png' : '/sis-logo-claro.png';
  if (variante === 'icono') {
    return (
      <img
        className={`marca-logo-icono ${className}`.trim()}
        src="/logos-empresas/sis-icono.png"
        alt=""
        aria-hidden="true"
        width={36}
        height={36}
      />
    );
  }

  if (variante === 'completa') {
    return (
      <div className={`marca marca-completa ${className}`.trim()}>
        <img className="marca-logo" src={logo} alt="SIS · Servicios Integrales en Sistemas" />
        <div className="marca-producto">
          <strong>MESA DE AYUDA TI</strong>
          {lema ? <em className="marca-lema">{lema}</em> : null}
        </div>
      </div>
    );
  }

  return (
    <div className={`marca ${className}`.trim()}>
      <img className="marca-logo" src={logo} alt="SIS · Servicios Integrales en Sistemas" />
      <div className="marca-producto">
        <strong>MESA DE AYUDA TI</strong>
        {lema ? <em className="marca-lema">{lema}</em> : null}
      </div>
    </div>
  );
}
