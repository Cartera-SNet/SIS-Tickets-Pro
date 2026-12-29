import { HistoryOutlined } from '@ant-design/icons';
import { Segmented } from 'antd';
import { useEffect, useState } from 'react';
import { ConfigSubnav } from '../components/ConfigSubnav';
import { PantallaVacia } from '../components/PantallaVacia';
import { TablaCargando } from '../components/TablaCargando';
import { ErrorHttp, api } from '../api/http';
import { useAlerta } from '../ui/alerta';

type Fila = { id: string; tipo: string; fecha: string; quien: string; sobre: string; detalle: string };

const FILTROS = [
  { value: '', label: 'Todo' },
  { value: 'usuario', label: 'Cuentas' },
  { value: 'cancelacion', label: 'Tickets cancelados' },
  { value: 'clave_temporal', label: 'Claves temporales' },
  { value: 'bloqueo_acceso', label: 'Bloqueos' },
];

const ETIQUETA: Record<string, string> = {
  usuario: 'Cuenta',
  cancelacion: 'Ticket cancelado',
  ticket_borrado: 'Ticket borrado',
  liberacion: 'Casos liberados',
  clave_temporal: 'Clave temporal',
  bloqueo_acceso: 'Bloqueo',
};

function fechaCorta(valor: string): string {
  return new Date(valor).toLocaleString('es-CO', { dateStyle: 'medium', timeStyle: 'short' });
}

/** Qué cambió, quién lo hizo y cuándo: roles, bajas, claves temporales, bloqueos y tickets cancelados. */
export function HistorialPage() {
  const alertar = useAlerta();
  const [tipo, setTipo] = useState('');
  const [filas, setFilas] = useState<Fila[] | null>(null);

  useEffect(() => {
    setFilas(null);
    api<Fila[]>(`/api/usuarios/historial${tipo ? `?tipo=${tipo}` : ''}`)
      .then(setFilas)
      .catch((error: unknown) => {
        setFilas([]);
        alertar(error instanceof ErrorHttp ? error.message : 'No se cargó el historial.');
      });
  }, [tipo, alertar]);

  return (
    <section className="config-page">
      <ConfigSubnav actual="Historial de cambios" />
      <div className="pagina-cabecera">
        <div>
          <h1>Historial de cambios</h1>
          <p>Lo último que se cambió en cuentas, claves y tickets.</p>
        </div>
        <Segmented options={FILTROS} value={tipo} onChange={(valor) => setTipo(String(valor))} />
      </div>
      <article className="tabla-caja">
        {filas === null ? (
          <TablaCargando columnas={4} />
        ) : filas.length === 0 ? (
          <PantallaVacia icono={<HistoryOutlined />} titulo="Sin cambios" texto="Aquí aparecerán los cambios nuevos." />
        ) : (
          <div className="tabla-scroll">
            <table className="tabla-sis">
              <thead>
                <tr>
                  <th>Cuándo</th>
                  <th>Qué</th>
                  <th>Sobre</th>
                  <th>Quién</th>
                </tr>
              </thead>
              <tbody>
                {filas.map((fila) => (
                  <tr key={fila.id}>
                    <td className="c-nowrap">{fechaCorta(fila.fecha)}</td>
                    <td>
                      <span className="chip-suave">{ETIQUETA[fila.tipo] ?? fila.tipo}</span> {fila.detalle}
                    </td>
                    <td>{fila.sobre || '—'}</td>
                    <td>{fila.quien}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </article>
    </section>
  );
}
