// Manual de usuario dentro de la app: uno para cada rol. El texto vive en manual-datos.ts.
import { Segmented } from 'antd';
import { useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import type { Sesion } from '../api/http';
import { INTRO, MANUALES, NOMBRE_ROL, type RolManual } from './manual-datos';

function rolDeManual(rol: string | undefined): RolManual {
  return rol === 'TECNICO' || rol === 'ADMINISTRADOR' ? rol : 'SOLICITANTE';
}

export function ManualPage() {
  const sesion = useOutletContext<Sesion | null>();
  const propio = rolDeManual(sesion?.rol);
  const [elegido, setElegido] = useState<RolManual>(propio);
  // Solo el administrador puede leer también los manuales de los otros roles (para capacitar a su equipo).
  const rol: RolManual = propio === 'ADMINISTRADOR' ? elegido : propio;

  return (
    <section className="manual-page">
      <div className="pagina-cabecera">
        <div>
          <h1>Manual del {NOMBRE_ROL[rol].toLowerCase()}</h1>
          <p>{INTRO[rol]}</p>
        </div>
        {propio === 'ADMINISTRADOR' && (
          <Segmented
            value={elegido}
            onChange={(valor) => setElegido(valor as RolManual)}
            options={(Object.keys(NOMBRE_ROL) as RolManual[]).map((valor) => ({ value: valor, label: NOMBRE_ROL[valor] }))}
          />
        )}
      </div>
      {MANUALES[rol].map((seccion) => (
        <article className="panel-tarjeta" key={`${rol}-${seccion.titulo}`}>
          <h2>{seccion.titulo}</h2>
          <ul>
            {seccion.pasos.map((paso) => (
              <li key={paso}>{paso}</li>
            ))}
          </ul>
          {seccion.figuras?.map((figura) => (
            <figure className="manual-figura" key={figura.src}>
              <img src={figura.src} alt={figura.alt} loading="lazy" />
              <figcaption>{figura.pie}</figcaption>
            </figure>
          ))}
        </article>
      ))}
    </section>
  );
}
