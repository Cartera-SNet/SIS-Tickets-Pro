import { Button, Select } from 'antd';
import { useEffect, useState } from 'react';
import { ConfigSubnav } from '../components/ConfigSubnav';
import { ErrorHttp, api } from '../api/http';
import { useAvisarEnVista } from '../ui/avisar';

type Fila = {
  evento: string;
  web: 'si' | 'no' | 'opcional';
  whatsapp: 'si' | 'no' | 'opcional';
  correo: 'si' | 'no' | 'opcional';
};

const OPCIONES = [
  { value: 'si', label: 'Sí' },
  { value: 'no', label: 'No' },
  { value: 'opcional', label: 'Opcional' },
];

export function MatrizPage() {
  const avisar = useAvisarEnVista();
  const [filas, setFilas] = useState<Fila[]>([]);
  const [aviso, setAviso] = useState('');
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    api<Fila[]>('/api/notificaciones/matriz')
      .then(setFilas)
      .catch((error: unknown) => setAviso(error instanceof ErrorHttp ? error.message : 'No se cargó la matriz.'));
  }, []);

  function cambiar(indice: number, canal: 'web' | 'whatsapp' | 'correo', valor: Fila['web']) {
    setFilas((actual) => actual.map((fila, i) => (i === indice ? { ...fila, [canal]: valor } : fila)));
  }

  async function guardar() {
    setGuardando(true);
    try {
      const guardada = await api<Fila[]>('/api/notificaciones/matriz', { method: 'PUT', body: filas });
      setFilas(guardada);
      avisar('Matriz guardada y auditada.');
    } catch (error) {
      avisar(error instanceof ErrorHttp ? error.message : 'No se guardó.');
    } finally {
      setGuardando(false);
    }
  }

  return (
    <section className="config-page">
      <ConfigSubnav actual="Matriz de avisos" />
      <div className="pagina-cabecera">
        <div>
          <h1>Matriz de avisos</h1>
          <p>
            Define por evento si se notifica por web, WhatsApp o correo. Quien no tiene celular verificado recibe por web
            y correo lo que iba a WhatsApp.
          </p>
        </div>
        <Button type="primary" loading={guardando} onClick={() => void guardar()}>
          Guardar matriz
        </Button>
      </div>
      {aviso && <p className="aviso-db">{aviso}</p>}

      <article className="tabla-caja panel-scroll config-matriz-caja">
        <div className="panel-scroll-cuerpo">
          <div className="tabla-scroll">
            <table className="tabla-sis">
              <thead>
                <tr>
                  <th>Evento</th>
                  <th>Web</th>
                  <th>WhatsApp</th>
                  <th>Correo</th>
                </tr>
              </thead>
              <tbody>
                {filas.map((fila, indice) => (
                  <tr key={fila.evento}>
                    <td>
                      <strong>{fila.evento}</strong>
                    </td>
                    <td>
                      <Select
                        style={{ width: 130 }}
                        value={fila.web}
                        options={OPCIONES}
                        onChange={(valor) => cambiar(indice, 'web', valor)}
                      />
                    </td>
                    <td>
                      <Select
                        style={{ width: 130 }}
                        value={fila.whatsapp}
                        options={OPCIONES}
                        onChange={(valor) => cambiar(indice, 'whatsapp', valor)}
                      />
                    </td>
                    <td>
                      <Select
                        style={{ width: 130 }}
                        value={fila.correo}
                        options={OPCIONES}
                        onChange={(valor) => cambiar(indice, 'correo', valor)}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {filas.length === 0 && !aviso && (
            <div className="vacio-caja">
              <strong>Sin eventos</strong>
              <p>La matriz aún no tiene filas cargadas.</p>
            </div>
          )}
        </div>
      </article>
    </section>
  );
}
