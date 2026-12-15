import { Button, Select } from 'antd';
import { useEffect, useState } from 'react';
import { useAlerta } from '../ui/alerta';
import { Link } from 'react-router-dom';
import { ErrorHttp, api } from '../api/http';
import { useAvisarEnVista } from '../ui/avisar';
import { claseNivel } from '../ui/etiquetas';

type Carga = {
  pendientes: {
    id: string;
    numero: string;
    titulo: string;
    nivel: string;
    estado: string;
    sede?: string;
    asisEstado?: string | null;
  }[];
  tecnicos: { id: string; nombre: string; esAdmin?: boolean; sede: string; niveles: string[]; abiertos: number }[];
};

export function AsignacionPage() {
  const avisar = useAvisarEnVista();
  const [carga, setCarga] = useState<Carga | null>(null);
  const alertar = useAlerta();
  const [asignando, setAsignando] = useState<string | null>(null);

  function cargar() {
    api<Carga>('/api/tickets/asignacion/carga')
      .then(setCarga)
      .catch((error: unknown) => alertar(error instanceof ErrorHttp ? error.message : 'No se pudo ver la carga.'));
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
          <p>
            Asigna cada caso a un técnico de su mismo nivel (un ticket N2 va a un técnico N2) o a un administrador. No
            se pide motivo: solo el responsable.
          </p>
        </div>
        <Button onClick={cargar}>Actualizar</Button>
      </div>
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
                  <th>Sede</th>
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
                    <td>
                      {ticket.titulo}
                      {ticket.asisEstado === 'ATENDIENDO' && (
                        <span className="chip chip-info chip-aparte">ASIS atendiendo</span>
                      )}
                      {(ticket.asisEstado === 'TECNICO_SOLICITADO' || ticket.asisEstado === 'DERIVADO') && (
                        <span className="chip chip-peligro chip-aparte">
                          {ticket.asisEstado === 'TECNICO_SOLICITADO' ? 'Pidió técnico' : 'Necesita técnico'}
                        </span>
                      )}
                    </td>
                    <td>{ticket.sede || '—'}</td>
                    <td>
                      <span className={claseNivel(ticket.nivel)}>{ticket.nivel}</span>
                    </td>
                    <td>
                      <Select
                        style={{ minWidth: 240 }}
                        popupMatchSelectWidth={false}
                        placeholder={`Técnico ${ticket.nivel} o administrador`}
                        loading={asignando === ticket.id}
                        notFoundContent={`No hay técnicos de ${ticket.nivel}. Asigna el nivel en Configuración → Usuarios.`}
                        options={(carga?.tecnicos ?? [])
                          .filter((tecnico) => tecnico.esAdmin || tecnico.niveles.includes(ticket.nivel))
                          .map((tecnico) => ({
                            value: tecnico.id,
                            label: `${tecnico.nombre} · ${tecnico.esAdmin ? 'N1-N2-N3' : tecnico.niveles.join('-')} · ${tecnico.sede || 'Sin sede'} · ${tecnico.abiertos} abiertos`,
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
                  <td>
                    {tecnico.niveles.length > 0 ? (
                      tecnico.niveles.map((nivel) => (
                        <span key={nivel} className={claseNivel(nivel)} style={{ marginRight: 4 }}>
                          {nivel}
                        </span>
                      ))
                    ) : (
                      <span className="chip chip-peligro">Sin nivel</span>
                    )}
                  </td>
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
