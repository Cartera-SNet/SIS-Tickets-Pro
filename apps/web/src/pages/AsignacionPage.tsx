import { Button, Checkbox, Select } from 'antd';
import { useEffect, useMemo, useState } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import { useAlerta } from '../ui/alerta';
import { ErrorHttp, type Sesion, api } from '../api/http';
import { useBorrarTickets } from '../components/BorrarTicketsModal';
import { useAvisarEnVista } from '../ui/avisar';
import { marcaTecnicoPedido } from '../ui/asis';
import { claseNivel } from '../ui/etiquetas';
import { useOrdenTabla } from '../ui/orden';
import { useEmpresaActiva } from '../ui/empresa-activa';
import { tecnicosValidos } from '../ui/gestion-ticket';
import { PantallaVacia } from '../components/PantallaVacia';
import { type EmpresaOpcion, useElegirEmpresa } from '../components/EmpresaAsignarModal';

type Carga = {
  pendientes: {
    id: string;
    numero: string;
    titulo: string;
    nivel: string;
    estado: string;
    sede?: string;
    sedeCodigo?: string | null;
    sedeId?: string | null;
    empresaCod?: string | null;
    asisEstado?: string | null;
  }[];
  tecnicos: {
    id: string;
    nombre: string;
    externa?: boolean;
    sedeId?: string | null;
    rol?: string;
    niveles: string[];
    abiertos: number;
    empresas?: EmpresaOpcion[];
  }[];
};

/**
 * Técnicos del nivel del ticket que atienden su empresa (los que no tienen empresas marcadas atienden todas).
 * Si ninguno la atiende, salen todos los del nivel y al asignar se pregunta la empresa.
 */
function tecnicosParaTicket(tecnicos: Carga['tecnicos'], ticket: Carga['pendientes'][number]) {
  // Un técnico de empresa externa solo atiende los casos de su empresa.
  const delNivel = tecnicosValidos(tecnicos, ticket.nivel, ticket.sedeId);
  if (!ticket.sedeCodigo) return delNivel;
  const queLaAtienden = delNivel.filter(
    (tecnico) =>
      (tecnico.empresas ?? []).length === 0 || (tecnico.empresas ?? []).some((e) => e.cod === ticket.sedeCodigo),
  );
  return queLaAtienden.length > 0 ? queLaAtienden : delNivel;
}

const ETIQUETA_ROL_CARGA: Record<string, string> = {
  TECNICO: 'Técnico',
  ADMINISTRADOR: 'Administrador',
  SOLICITANTE: 'Solicitante',
};

export function AsignacionPage() {
  const avisar = useAvisarEnVista();
  const [carga, setCarga] = useState<Carga | null>(null);
  const alertar = useAlerta();
  const { sedeId: sedeActiva, empresaCod } = useEmpresaActiva();
  const { elegir, ventana: ventanaEmpresa } = useElegirEmpresa();
  const [asignando, setAsignando] = useState<string | null>(null);
  const sesion = useOutletContext<Sesion | null>();
  const puedeBorrar = Boolean(sesion?.permisos.includes('tickets.borrar'));
  const [marcados, setMarcados] = useState<string[]>([]);
  const { pedirBorrar, ventana } = useBorrarTickets(() => {
    setMarcados([]);
    cargar();
  });

  function cargar() {
    const qs = sedeActiva ? `?sedeId=${encodeURIComponent(sedeActiva)}` : '';
    api<Carga>(`/api/tickets/asignacion/carga${qs}`)
      .then((nueva) => {
        setCarga(nueva);
        // Solo siguen marcados los que todavía están en la lista.
        setMarcados((actual) => actual.filter((id) => nueva.pendientes.some((ticket) => ticket.id === id)));
      })
      .catch((error: unknown) => alertar(error instanceof ErrorHttp ? error.message : 'No se pudo ver la carga.'));
  }

  useEffect(() => {
    cargar();
  }, [sedeActiva]);

  async function asignar(ticketId: string, responsableId: string) {
    if (!responsableId) {
      return;
    }
    const ticket = carga?.pendientes.find((fila) => fila.id === ticketId);
    const tecnico = carga?.tecnicos.find((fila) => fila.id === responsableId);
    const empresa = await elegir({
      ticket: ticket?.numero ?? 'este ticket',
      tecnico: tecnico?.nombre ?? 'El técnico',
      empresas: tecnico?.empresas ?? [],
      sugerida: ticket?.sedeCodigo ?? null,
    });
    if (!empresa) {
      cargar();
      return;
    }
    setAsignando(ticketId);
    try {
      await api(`/api/tickets/${ticketId}/asignar`, { method: 'POST', body: { responsableId, ...empresa } });
      avisar('Ticket asignado. El solicitante y el técnico reciben alerta.');
      cargar();
    } catch (error) {
      avisar(error instanceof ErrorHttp ? error.message : 'No se pudo asignar.');
    } finally {
      setAsignando(null);
    }
  }

  // Con una empresa activa, solo se ven los pendientes de esa empresa.
  const cargaVista = useMemo(
    () =>
      carga && sedeActiva
        ? {
            ...carga,
            pendientes: carga.pendientes.filter(
              (fila) =>
                fila.sedeId === sedeActiva && (!empresaCod || !fila.empresaCod || fila.empresaCod === empresaCod),
            ),
          }
        : carga,
    [carga, sedeActiva, empresaCod],
  );
  const { ordenadas: pendientesOrdenados, titulo: tituloOrden } = useOrdenTabla(cargaVista?.pendientes ?? [], {
    numero: (fila) => fila.numero,
    titulo: (fila) => fila.titulo,
    sede: (fila) => fila.sede,
    nivel: (fila) => fila.nivel,
  });

  return (
    <section>
      <div className="pagina-cabecera">
        <div>
          <h1>Asignación</h1>
          <p>
            Asigna cada caso a un técnico de su mismo nivel (un ticket N2 va a un técnico N2). No se pide motivo: solo
            el responsable.
          </p>
        </div>
        <Button onClick={cargar}>Actualizar</Button>
      </div>
      <article className="panel-tarjeta">
        <div className="panel-titulo">
          <h2>Pendientes de asignar</h2>
          <span className="chip-suave">{cargaVista?.pendientes.length ?? 0}</span>
        </div>
        {puedeBorrar && (cargaVista?.pendientes.length ?? 0) > 0 && (
          <div className="borrar-barra">
            <Button danger disabled={marcados.length === 0} onClick={() => pedirBorrar(marcados)}>
              Borrar seleccionados{marcados.length > 0 ? ` (${marcados.length})` : ''}
            </Button>
            <Button danger onClick={() => pedirBorrar((cargaVista?.pendientes ?? []).map((ticket) => ticket.id))}>
              Borrar todo
            </Button>
          </div>
        )}
        {(cargaVista?.pendientes.length ?? 0) === 0 ? (
          <PantallaVacia
            titulo="No hay pendientes"
            texto="Cuando lleguen tickets nuevos aparecerán aquí para asignarlos."
          />
        ) : (
          <div className="tabla-scroll">
            <table className="tabla-sis tabla-asig-tarjetas">
              <thead>
                <tr>
                  {puedeBorrar && (
                    <th className="celda-marca">
                      <Checkbox
                        aria-label="Marcar todos"
                        checked={marcados.length > 0 && marcados.length === (cargaVista?.pendientes.length ?? 0)}
                        indeterminate={marcados.length > 0 && marcados.length < (cargaVista?.pendientes.length ?? 0)}
                        onChange={(evento) =>
                          setMarcados(
                            evento.target.checked ? (cargaVista?.pendientes ?? []).map((ticket) => ticket.id) : [],
                          )
                        }
                      />
                    </th>
                  )}
                  {tituloOrden('numero', 'Ticket')}
                  {tituloOrden('titulo', 'Asunto')}
                  {tituloOrden('sede', 'Sede')}
                  {tituloOrden('nivel', 'Nivel')}
                  <th>Asignar a</th>
                </tr>
              </thead>
              <tbody>
                {pendientesOrdenados.map((ticket) => (
                  <tr key={ticket.id}>
                    {puedeBorrar && (
                      <td className="celda-marca">
                        <Checkbox
                          aria-label={`Marcar ${ticket.numero}`}
                          checked={marcados.includes(ticket.id)}
                          onChange={(evento) =>
                            setMarcados((actual) =>
                              evento.target.checked ? [...actual, ticket.id] : actual.filter((id) => id !== ticket.id),
                            )
                          }
                        />
                      </td>
                    )}
                    <td className="celda-ticket">
                      <Link to={`/tickets/${ticket.id}`}>{ticket.numero}</Link>
                    </td>
                    <td className="celda-asunto-asig">
                      {ticket.titulo}
                      {marcaTecnicoPedido(ticket.asisEstado) && (
                        <span className="chip chip-peligro chip-aparte">{marcaTecnicoPedido(ticket.asisEstado)}</span>
                      )}
                    </td>
                    <td className="celda-sede">{ticket.sede || '—'}</td>
                    <td className="celda-nivel">
                      <span className={claseNivel(ticket.nivel)}>{ticket.nivel}</span>
                    </td>
                    <td className="celda-asignar">
                      <Select
                        style={{ minWidth: 240 }}
                        popupMatchSelectWidth={false}
                        placeholder={`Técnico ${ticket.nivel}`}
                        loading={asignando === ticket.id}
                        notFoundContent={`No hay técnicos de ${ticket.nivel}. ${
                          sesion?.externa
                            ? 'Agrégalos en «Mi empresa».'
                            : 'Asigna el nivel en Configuración → Usuarios.'
                        }`}
                        options={tecnicosParaTicket(cargaVista?.tecnicos ?? [], ticket).map((tecnico) => ({
                          value: tecnico.id,
                          label: tecnico.nombre,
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
          <table className="tabla-sis tabla-carga-tarjetas">
            <thead>
              <tr>
                <th>Persona</th>
                <th>Tipo</th>
                <th>Rol</th>
                <th>Niveles</th>
                <th>Empresas</th>
                <th>Abiertos</th>
              </tr>
            </thead>
            <tbody>
              {(cargaVista?.tecnicos ?? []).map((tecnico) => (
                <tr key={tecnico.id}>
                  <td>{tecnico.nombre}</td>
                  <td data-etiqueta="Tipo">{tecnico.externa ? 'Externo' : 'Grupo'}</td>
                  <td data-etiqueta="Rol">{ETIQUETA_ROL_CARGA[tecnico.rol ?? 'TECNICO'] ?? 'Técnico'}</td>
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
                  <td data-etiqueta="Empresas">
                    {tecnico.externa
                      ? '—'
                      : (tecnico.empresas ?? []).map((empresa) => empresa.cod).join(', ') || 'Todas'}
                  </td>
                  <td>{tecnico.abiertos}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </article>
      {ventana}
      {ventanaEmpresa}
    </section>
  );
}
