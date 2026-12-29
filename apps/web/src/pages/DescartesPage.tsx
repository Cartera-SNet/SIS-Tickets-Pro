import { Button } from 'antd';
import { useEffect, useState } from 'react';
import { useAlerta } from '../ui/alerta';
import { ErrorHttp, api } from '../api/http';
import { PantallaVacia } from '../components/PantallaVacia';
import { PiePaginas } from '../components/PiePaginas';

type Descarte = { id: string; numero: string; titulo: string; estadoNombre?: string };
const POR_PAGINA = 20;

export function DescartesPage() {
  const [casos, setCasos] = useState<Descarte[]>([]);
  const [pagina, setPagina] = useState(1);
  const [total, setTotal] = useState(0);
  const alertar = useAlerta();

  function cargar() {
    api<{ items: Descarte[]; total?: number; pagina?: number }>(
      `/api/tickets?estado=DESCARTADO&pagina=${pagina}&limit=${POR_PAGINA}`,
    )
      .then((cuerpo) => {
        setCasos(cuerpo.items);
        setTotal(cuerpo.total ?? cuerpo.items.length);
        if (cuerpo.pagina && cuerpo.pagina !== pagina) setPagina(cuerpo.pagina);
      })
      .catch((error: unknown) => alertar(error instanceof ErrorHttp ? error.message : 'No se cargaron los descartes.'));
  }

  useEffect(() => {
    cargar();
  }, [pagina]);

  async function reabrir(id: string) {
    try {
      await api(`/api/tickets/${id}/reabrir-descarte`, { method: 'POST' });
      cargar();
    } catch (error) {
      alertar(error instanceof ErrorHttp ? error.message : 'No se pudo reabrir.');
    }
  }

  return (
    <section className="descartes-pagina">
      <h1>Solicitudes descartadas</h1>
      <p className="descartes-sub">
        Son pedidos de software. Si la clasificación se equivocó, se reabren como soporte.
      </p>
      <article className="tabla-caja">
        {casos.length === 0 ? (
          <PantallaVacia titulo="No hay descartes." />
        ) : (
          <ul className="descartes-lista">
            {casos.map((caso) => (
              <li key={caso.id} className="descartes-fila">
                <strong className="descartes-numero">{caso.numero}</strong>
                <span className="descartes-titulo">{caso.titulo}</span>
                <Button onClick={() => reabrir(caso.id)}>Reabrir como soporte</Button>
              </li>
            ))}
          </ul>
        )}
        <PiePaginas pagina={pagina} porPagina={POR_PAGINA} total={total} alCambiar={setPagina} />
      </article>
    </section>
  );
}
