import { useEffect, useState } from 'react';
import { useAlerta } from '../ui/alerta';
import { ConfigSubnav } from '../components/ConfigSubnav';
import { ErrorHttp, api } from '../api/http';
import { PantallaVacia } from '../components/PantallaVacia';

type Plantilla = { id: string; nombre: string; contenido: string; idioma: string; estadoAprobacion: string };

function chipEstado(estado: string): string {
  const e = estado.toUpperCase();
  if (e.includes('APROB') || e.includes('APPROVED')) return 'chip chip-ok';
  if (e.includes('PEND') || e.includes('PENDING')) return 'chip chip-aviso';
  if (e.includes('RECHAZ') || e.includes('REJECT')) return 'chip chip-peligro';
  return 'chip chip-info';
}

export function PlantillasPage() {
  const [filas, setFilas] = useState<Plantilla[]>([]);
  const alertar = useAlerta();

  useEffect(() => {
    api<Plantilla[]>('/api/whatsapp/plantillas')
      .then(setFilas)
      .catch((error: unknown) =>
        alertar(error instanceof ErrorHttp ? error.message : 'No se cargaron las plantillas.'),
      );
  }, []);

  return (
    <section className="config-page">
      <ConfigSubnav actual="Plantillas de WhatsApp" />
      <div className="pagina-cabecera">
        <div>
          <h1>Plantillas de WhatsApp</h1>
          <p>El estado es el de aprobación en Meta. El contenido no sale del servidor hacia otro canal.</p>
        </div>
        <span className="chip-suave">{filas.length} plantillas</span>
      </div>
      {filas.length === 0 ? (
        <article className="panel-tarjeta">
          <PantallaVacia
            titulo="Sin plantillas"
            texto="Cuando Meta apruebe plantillas aparecerán aquí con su idioma y estado."
          />
        </article>
      ) : (
        <div className="config-plantillas-rejilla">
          {filas.map((fila) => (
            <article className="panel-tarjeta plantilla-card" key={fila.id}>
              <div className="panel-titulo">
                <h2>{fila.nombre}</h2>
                <span className={chipEstado(fila.estadoAprobacion)}>{fila.estadoAprobacion}</span>
              </div>
              <div className="dato-fila">
                <span>Idioma</span>
                <span>{fila.idioma}</span>
              </div>
              <p className="plantilla-contenido">{fila.contenido}</p>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
