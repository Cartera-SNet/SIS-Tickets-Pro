import { Button, Select } from 'antd';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ErrorHttp, api } from '../api/http';
import { useAvisarEnVista } from '../ui/avisar';
import { claseNivel } from '../ui/etiquetas';

type Carga = {
  pendientes: { id: string; numero: string; titulo: string; nivel: string; estado: string }[];
  tecnicos: { id: string; nombre: string; sede: string; niveles: string[]; abiertos: number }[];
};

export function AsignacionPage() {
  const avisar = useAvisarEnVista();
  const [carga, setCarga] = useState<Carga | null>(null);
  const [aviso, setAviso] = useState('');
  const [asignando, setAsignando] = useState<string | null>(null);

  function cargar() {
    api<Carga>('/api/tickets/asignacion/carga')
      .then(setCarga)
      .catch((error: unknown) => setAviso(error instanceof ErrorHttp ? error.message : 'No se pudo ver la carga.'));
  }

  useEffect(() => {
    cargar();
  }, []);

  async function asignar(ticketId: string, responsableId: string) {
    if (!responsableId) {
      return;
    }
    setAsignando(ticketId);
    try {
      await api(`/api/tickets/${ticketId}/asignar`, { method: 'POST', body: { responsableId } });
      avisar('Ticket asignado. El solicitante y el técnico reciben alerta.');
      cargar();
    } catch (error) {
      avisar(error instanceof ErrorHttp ? error.message : 'No se pudo asignar.');
    } finally {
      setAsignando(null);
    }
  }

  return (
    <section>
      <div className="pagina-cabecera">
        <div>
          <h1>Asignación</h1>
          <p>Asigna casos pendientes a un técnico o administrador. No se pide motivo: solo el responsable.</p>
        </div>
        <Button onClick={cargar}>Actualizar</Button>
      </div>
      {aviso && <p className="aviso-db">{aviso}</p>}

      <article className="panel-tarjeta">
        <div className="panel-titulo">
          <h2>Pendientes de asignar</h2>
          <span className="chip-suave">{carga?.pendientes.length ?? 0}</span>
        </div>
        {(carga?.pendientes.length ?? 0) === 0 ? (
          <div className="vacio-caja">
            <strong>No hay pendientes</strong>
            <p>Cuando lleguen tickets nuevos aparecerán aquí para asignarlos.</p>
          </div>
        ) : (
          <div className="tabla-scroll">
            <table className="tabla-sis">
              <thead>
                <tr>
                  <th>Ticket</th>
                  <th>Asunto</th>
                  <th>Nivel</th>
                  <th>Asignar a</th>
                </tr>
              </thead>
              <tbody>
                {(carga?.pendientes ?? []).map((ticket) => (
                  <tr key={ticket.id}>
                    <td>
                      <Link to={`/tickets/${ticket.id}`}>{ticket.numero}</Link>
                    </td>
                    <td>{ticket.titulo}</td>
                    <td>
                      <span className={claseNivel(ticket.nivel)}>{ticket.nivel}</span>
                    </td>
                    <td>
                      <Select
                        style={{ minWidth: 220 }}
                        placeholder="Técnico o admin"
                        loading={asignando === ticket.id}
                        options={(carga?.tecnicos ?? []).map((tecnico) => ({
                          value: tecnico.id,
                          label: `${tecnico.nombre} · ${tecnico.abiertos} abiertos`,
                        }))}
                        onChange={(valor) => void asignar(ticket.id, valor)}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </article>

      <article className="panel-tarjeta">
        <div className="panel-titulo">
          <h2>Carga del equipo</h2>
        </div>
        <div className="tabla-scroll">
          <table className="tabla-sis">
            <thead>
              <tr>
                <th>Persona</th>
                <th>Sede</th>
                <th>Niveles</th>
                <th>Abiertos</th>
              </tr>
            </thead>
            <tbody>
              {(carga?.tecnicos ?? []).map((tecnico) => (
                <tr key={tecnico.id}>
                  <td>{tecnico.nombre}</td>
                  <td>{tecnico.sede || '—'}</td>
                  <td>{tecnico.niveles.join(', ') || '—'}</td>
                  <td>{tecnico.abiertos}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </article>
    </section>
  );
}
