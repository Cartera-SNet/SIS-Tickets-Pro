import { Button, Checkbox, Input, Select } from 'antd';
import { useEffect, useMemo, useState } from 'react';
import { useAlerta } from '../ui/alerta';
import { Link, useNavigate, useOutletContext, useSearchParams } from 'react-router-dom';
import { ErrorHttp, type Sesion, api } from '../api/http';
import { useTiempoReal } from '../api/tiempo-real';
import { ETIQUETA_ESTADO, claseAns, claseEstado, claseNivel, etiquetaEstado, restanteAns } from '../ui/etiquetas';
import { marcaTecnicoPedido, quienAtiende } from '../ui/asis';
import { useToasts } from '../ui/Toasts';
import { useBorrarTickets } from '../components/BorrarTicketsModal';

type Ticket = {
  id: string;
  numero: string;
  titulo: string;
  estado: string;
  estadoNombre?: string;
  nivel: string;
  canal: string;
  categoria: string;
  responsableNombre?: string | null;
  asisEstado?: string | null;
  fechaObjetivoSolucion: string | null;
  actas?: string[];
};

const CERRADOS = new Set(['CERRADO', 'CERRADO_CON_ACTA', 'CERRADO_SIN_FIRMA', 'DESCARTADO', 'CANCELADO']);

export function TicketsPage() {
  const sesion = useOutletContext<Sesion | null>();
  const navigate = useNavigate();
  const { mostrar } = useToasts();
  const { on } = useTiempoReal();
  const [params, setParams] = useSearchParams();
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const alertar = useAlerta();
  const [estado, setEstado] = useState<string>();
  const [nivel, setNivel] = useState<string>();
  const [canal, setCanal] = useState<string>();
  const [busqueda, setBusqueda] = useState(() => params.get('q') ?? '');
  const veBandejaMesa = Boolean(sesion?.permisos.includes('tickets.ver_sede'));
  const puedeBorrar = Boolean(sesion?.permisos.includes('tickets.borrar'));
  const [marcados, setMarcados] = useState<string[]>([]);
  const { pedirBorrar, ventana } = useBorrarTickets(() => {
    setMarcados([]);
    cargar({ estado, nivel, canal, q: busqueda });
  });

  function cargar(filtros: { estado?: string; nivel?: string; canal?: string; q?: string } = {}) {
    const consulta = new URLSearchParams();
    if (filtros.estado) consulta.set('estado', filtros.estado);
    if (filtros.nivel) consulta.set('nivel', filtros.nivel);
    if (filtros.canal) consulta.set('canal', filtros.canal);
    const texto = (filtros.q ?? busqueda).trim();
    if (texto) consulta.set('q', texto);
    if (texto) consulta.set('limit', '50');
    const qs = consulta.toString();
    api<{ items: Ticket[] }>(`/api/tickets${qs ? `?${qs}` : ''}`)
      .then((cuerpo) => {
        setTickets(cuerpo.items);
        setMarcados((actual) => actual.filter((id) => cuerpo.items.some((ticket) => ticket.id === id)));
      })
      .catch((error: unknown) =>
        alertar(error instanceof ErrorHttp ? error.message : 'No se pudieron cargar los casos.'),
      );
  }

  useEffect(() => {
    const q = params.get('q');
    if (q !== null) {
      setBusqueda(q);
      cargar({ q });
      return;
    }
    cargar();
  }, [params]);

  useEffect(() => {
    if (!veBandejaMesa) {
      return;
    }
    return on('ticket:creado', ((payload: Ticket & { id: string; numero: string; titulo?: string }) => {
      setTickets((actual) => {
        if (actual.some((item) => item.id === payload.id)) {
          return actual;
        }
        return [
          {
            id: payload.id,
            numero: payload.numero,
            titulo: payload.titulo ?? 'Nuevo caso',
            estado: payload.estado ?? 'NUEVO',
            estadoNombre: payload.estadoNombre,
            nivel: payload.nivel ?? 'N1',
            canal: payload.canal ?? 'WEB',
            categoria: payload.categoria ?? '',
            responsableNombre: payload.responsableNombre ?? null,
            asisEstado: payload.asisEstado ?? null,
            fechaObjetivoSolucion: payload.fechaObjetivoSolucion ?? null,
          },
          ...actual,
        ];
      });
      mostrar({
        titulo: `Nuevo ticket ${payload.numero}`,
        cuerpo: payload.titulo ?? 'Caso creado',
        href: `/tickets/${payload.id}`,
      });
    }) as (...args: never[]) => void);
  }, [veBandejaMesa, mostrar, on]);

  // Acceso directo desde el inicio: «?ver=vencidos» o «?ver=sin-asignar».
  const ver = params.get('ver') === 'vencidos' || params.get('ver') === 'sin-asignar' ? params.get('ver') : null;
  const visibles = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    const ahora = Date.now();
    const base =
      ver === 'vencidos'
        ? tickets.filter(
            (ticket) =>
              !CERRADOS.has(ticket.estado) &&
              ticket.fechaObjetivoSolucion !== null &&
              new Date(ticket.fechaObjetivoSolucion).getTime() <= ahora,
          )
        : ver === 'sin-asignar'
          ? tickets.filter((ticket) => !CERRADOS.has(ticket.estado) && !ticket.responsableNombre)
          : tickets;
    if (!q) return base;
    return base.filter(
      (ticket) =>
        ticket.numero.toLowerCase().includes(q) ||
        ticket.titulo.toLowerCase().includes(q) ||
        (ticket.categoria ?? '').toLowerCase().includes(q) ||
        quienAtiende({ responsable: ticket.responsableNombre, asisEstado: ticket.asisEstado })
          .toLowerCase()
          .includes(q) ||
        (ticket.responsableNombre ?? '').toLowerCase().includes(q) ||
        (ticket.actas ?? []).some((acta) => acta.toLowerCase().includes(q)),
    );
  }, [tickets, busqueda, ver]);

  const abiertos = tickets.filter((ticket) => !CERRADOS.has(ticket.estado)).length;
  const puedeCrear = sesion?.permisos.includes('tickets.crear');
  const puedeAsignar = sesion?.permisos.includes('tickets.asignar');
  const puedeDescartes = sesion?.permisos.includes('descartes.revisar');

  return (
    <section>
      <div className="pagina-cabecera">
        <div>
          <h1>Bandeja de tickets</h1>
          <p>
            {abiertos} abiertos · filtrada según tus permisos
            {sesion ? ` · ${sesion.nombre}` : ''}
          </p>
        </div>
        <div className="pagina-acciones">
          {puedeAsignar && <Button onClick={() => navigate('/tickets/asignacion')}>Asignar tickets</Button>}
          {puedeDescartes && <Button onClick={() => navigate('/tickets/descartes')}>Descartes</Button>}
          {puedeCrear && (
            <Button type="primary" onClick={() => navigate('/tickets/nuevo')}>
              + Nuevo ticket
            </Button>
          )}
        </div>
      </div>

      <div className="filtros-barra">
        <Input
          allowClear
          placeholder="Buscar por ticket, acta (AC-…), asunto, categoría o responsable…"
          className="filtros-buscar"
          value={busqueda}
          onChange={(evento) => setBusqueda(evento.target.value)}
          onPressEnter={() => cargar({ estado, nivel, canal, q: busqueda })}
        />
        <Select
          allowClear
          placeholder="Estado"
          style={{ width: 170 }}
          value={estado}
          onChange={setEstado}
          options={Object.entries(ETIQUETA_ESTADO).map(([value, label]) => ({ value, label }))}
        />
        <Select
          allowClear
          placeholder="Nivel"
          style={{ width: 100 }}
          value={nivel}
          onChange={setNivel}
          options={['N1', 'N2', 'N3'].map((value) => ({ value, label: value }))}
        />
        <Select
          allowClear
          placeholder="Canal"
          style={{ width: 130 }}
          value={canal}
          onChange={setCanal}
          options={[
            { value: 'WEB', label: 'Web' },
            { value: 'WHATSAPP', label: 'WhatsApp' },
          ]}
        />
        <Button type="primary" onClick={() => cargar({ estado, nivel, canal, q: busqueda })}>
          Filtrar
        </Button>
      </div>

      {ver && (
        <div className="filtro-rapido">
          <span>
            Mostrando solo: <strong>{ver === 'vencidos' ? 'tickets vencidos' : 'tickets sin asignar'}</strong> (
            {visibles.length})
          </span>
          <Button size="small" onClick={() => setParams({})}>
            Ver todos
          </Button>
        </div>
      )}

      <article className="tabla-caja">
        {visibles.length === 0 && (
          <div className="vacio-caja">
            <strong>No hay casos con estos filtros</strong>
            <p>Prueba limpiar la búsqueda o crea un ticket nuevo.</p>
            {puedeCrear && (
              <Button type="primary" onClick={() => navigate('/tickets/nuevo')}>
                + Nuevo ticket
              </Button>
            )}
          </div>
        )}
        {puedeBorrar && visibles.length > 0 && (
          <div className="borrar-barra">
            <Button danger disabled={marcados.length === 0} onClick={() => pedirBorrar(marcados)}>
              Borrar seleccionados{marcados.length > 0 ? ` (${marcados.length})` : ''}
            </Button>
            <Button danger onClick={() => pedirBorrar(visibles.map((ticket) => ticket.id))}>
              Borrar todo
            </Button>
          </div>
        )}
        {visibles.length > 0 && (
          <div className="tabla-scroll">
            <table className="tabla-sis tabla-tarjetas">
              <thead>
                <tr>
                  {puedeBorrar && (
                    <th className="celda-marca">
                      <Checkbox
                        aria-label="Marcar todos"
                        checked={marcados.length > 0 && marcados.length === visibles.length}
                        indeterminate={marcados.length > 0 && marcados.length < visibles.length}
                        onChange={(evento) =>
                          setMarcados(evento.target.checked ? visibles.map((ticket) => ticket.id) : [])
                        }
                      />
                    </th>
                  )}
                  <th>Ticket</th>
                  <th>Asunto</th>
                  <th>Categoría</th>
                  <th>Nivel</th>
                  <th>Canal</th>
                  <th>Responsable</th>
                  <th>ANS</th>
                  <th>Estado</th>
                </tr>
              </thead>
              <tbody>
                {visibles.map((ticket) => (
                  <tr key={ticket.id} className="fila-click" onClick={() => navigate(`/tickets/${ticket.id}`)}>
                    {puedeBorrar && (
                      <td className="celda-marca" onClick={(evento) => evento.stopPropagation()}>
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
                    <td className="c-ticket" style={{ whiteSpace: 'nowrap' }}>
                      <Link to={`/tickets/${ticket.id}`} onClick={(e) => e.stopPropagation()}>
                        {ticket.numero}
                      </Link>
                      {(ticket.actas?.length ?? 0) > 0 && (
                        <div style={{ color: 'var(--text-muted)', fontSize: 12 }}>
                          Acta {(ticket.actas ?? []).join(' · ')}
                        </div>
                      )}
                    </td>
                    <td className="c-asunto">
                      <span className="celda-asunto" title={ticket.titulo}>
                        {ticket.titulo}
                      </span>
                    </td>
                    <td className="c-categoria">{ticket.categoria || '—'}</td>
                    <td className="c-nivel">
                      <span className={claseNivel(ticket.nivel)}>{ticket.nivel}</span>
                    </td>
                    <td className="c-canal">
                      <span className={ticket.canal === 'WHATSAPP' ? 'chip chip-ok' : 'chip'}>
                        {ticket.canal === 'WHATSAPP' ? 'WhatsApp' : 'Web'}
                      </span>
                    </td>
                    <td className="c-resp">
                      {quienAtiende({ responsable: ticket.responsableNombre, asisEstado: ticket.asisEstado })}
                      {!ticket.responsableNombre && marcaTecnicoPedido(ticket.asisEstado) && (
                        <span className="chip chip-peligro chip-aparte">{marcaTecnicoPedido(ticket.asisEstado)}</span>
                      )}
                    </td>
                    <td className={`c-ans ${claseAns(ticket.fechaObjetivoSolucion)}`}>
                      {restanteAns(ticket.fechaObjetivoSolucion)}
                    </td>
                    <td className="c-estado">
                      <span className={claseEstado(ticket.estado)}>
                        {etiquetaEstado(ticket.estado, ticket.estadoNombre)}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {visibles.length > 0 && (
          <footer className="tabla-pie">
            <span>
              Mostrando {visibles.length} de {tickets.length}
            </span>
          </footer>
        )}
      </article>
      {ventana}
    </section>
  );
}
