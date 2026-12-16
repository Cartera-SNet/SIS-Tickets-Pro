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
import { PantallaVacia } from '../components/PantallaVacia';
import { useEmpresaActiva } from '../ui/empresa-activa';
import { TablaCargando } from '../components/TablaCargando';

type Ticket = {
  id: string;
  numero: string;
  titulo: string;
  estado: string;
  estadoNombre?: string;
  nivel: string;
  canal: string;
  categoria: string;
  empresa?: string | null;
  empresaExterna?: boolean;
  responsableNombre?: string | null;
  responsableId?: string | null;
  solicitanteId?: string | null;
  asisEstado?: string | null;
  fechaObjetivoSolucion: string | null;
  actas?: string[];
};

type Columna = 'numero' | 'titulo' | 'categoria' | 'nivel' | 'responsable' | 'ans' | 'estado';
type Orden = { columna: Columna; sentido: 'asc' | 'desc' } | null;
type Guardado = { estado?: string; nivel?: string; canal?: string; orden?: Orden };

const CLAVE_FILTROS = 'sis-filtros-tickets';

/** Lo último que la persona eligió en esta pantalla (filtros y orden). */
function leerGuardado(usuarioId?: string): Guardado {
  try {
    const crudo = window.localStorage.getItem(`${CLAVE_FILTROS}:${usuarioId ?? ''}`);
    return crudo ? (JSON.parse(crudo) as Guardado) : {};
  } catch {
    return {};
  }
}

function guardar(usuarioId: string | undefined, valor: Guardado) {
  try {
    window.localStorage.setItem(`${CLAVE_FILTROS}:${usuarioId ?? ''}`, JSON.stringify(valor));
  } catch {
    // Sin almacenamiento: simplemente no se recuerda.
  }
}

const RAPIDOS = [
  { valor: '', texto: 'Todos' },
  { valor: 'mios', texto: 'Mis tickets' },
  { valor: 'vencidos', texto: 'Vencidos' },
  { valor: 'sin-asignar', texto: 'Sin asignar' },
] as const;

const CERRADOS = new Set(['CERRADO', 'CERRADO_CON_ACTA', 'CERRADO_SIN_FIRMA', 'DESCARTADO', 'CANCELADO']);

export function TicketsPage() {
  const sesion = useOutletContext<Sesion | null>();
  const navigate = useNavigate();
  const { mostrar } = useToasts();
  const { on } = useTiempoReal();
  const [params, setParams] = useSearchParams();
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const alertar = useAlerta();
  const guardado = useMemo(() => leerGuardado(sesion?.id), [sesion?.id]);
  const [estado, setEstado] = useState<string | undefined>(guardado.estado);
  const [nivel, setNivel] = useState<string | undefined>(guardado.nivel);
  const [canal, setCanal] = useState<string | undefined>(guardado.canal);
  const [orden, setOrden] = useState<Orden>(guardado.orden ?? null);
  const [cargando, setCargando] = useState(true);
  const [busqueda, setBusqueda] = useState(() => params.get('q') ?? '');
  const veBandejaMesa = Boolean(sesion?.permisos.includes('tickets.ver_sede'));
  // El personal del grupo ve de qué empresa es cada caso (las empresas externas incluidas).
  const veEmpresa = veBandejaMesa && !sesion?.externa;
  const puedeBorrar = Boolean(sesion?.permisos.includes('tickets.borrar'));
  const [marcados, setMarcados] = useState<string[]>([]);
  const { sedeId: sedeActiva, empresaCod } = useEmpresaActiva();
  const { pedirBorrar, ventana } = useBorrarTickets(() => {
    setMarcados([]);
    cargar({ estado, nivel, canal, q: busqueda });
  });

  function cargar(filtros: { estado?: string; nivel?: string; canal?: string; q?: string } = {}) {
    const consulta = new URLSearchParams();
    if (filtros.estado) consulta.set('estado', filtros.estado);
    if (filtros.nivel) consulta.set('nivel', filtros.nivel);
    if (filtros.canal) consulta.set('canal', filtros.canal);
    if (sedeActiva) consulta.set('sedeId', sedeActiva);
    if (empresaCod) consulta.set('empresaCod', empresaCod);
    const texto = (filtros.q ?? busqueda).trim();
    if (texto) consulta.set('q', texto);
    if (texto) consulta.set('limit', '50');
    const qs = consulta.toString();
    guardar(sesion?.id, { estado: filtros.estado, nivel: filtros.nivel, canal: filtros.canal, orden });
    setCargando(true);
    api<{ items: Ticket[] }>(`/api/tickets${qs ? `?${qs}` : ''}`)
      .then((cuerpo) => {
        setTickets(cuerpo.items);
        setMarcados((actual) => actual.filter((id) => cuerpo.items.some((ticket) => ticket.id === id)));
      })
      .catch((error: unknown) =>
        alertar(error instanceof ErrorHttp ? error.message : 'No se pudieron cargar los casos.'),
      )
      .finally(() => setCargando(false));
  }

  useEffect(() => {
    const q = params.get('q');
    if (q !== null) {
      setBusqueda(q);
      cargar({ estado, nivel, canal, q });
      return;
    }
    cargar({ estado, nivel, canal });
  }, [params, sedeActiva, empresaCod]);

  function ordenarPor(columna: Columna) {
    const siguiente: Orden =
      orden?.columna !== columna
        ? { columna, sentido: 'asc' }
        : orden.sentido === 'asc'
          ? { columna, sentido: 'desc' }
          : null;
    setOrden(siguiente);
    guardar(sesion?.id, { estado, nivel, canal, orden: siguiente });
  }

  function limpiarFiltros() {
    setEstado(undefined);
    setNivel(undefined);
    setCanal(undefined);
    setBusqueda('');
    guardar(sesion?.id, { orden });
    setParams({});
    cargar({});
  }

  function elegirRapido(valor: string) {
    const nuevo = new URLSearchParams(params);
    if (valor) nuevo.set('ver', valor);
    else nuevo.delete('ver');
    setParams(nuevo);
  }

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
  const verParam = params.get('ver');
  const ver = verParam === 'vencidos' || verParam === 'sin-asignar' || verParam === 'mios' ? verParam : null;
  const esMio = (ticket: Ticket) =>
    Boolean(sesion?.id) && (ticket.responsableId === sesion?.id || ticket.solicitanteId === sesion?.id);
  const esVencido = (ticket: Ticket) =>
    !CERRADOS.has(ticket.estado) &&
    ticket.fechaObjetivoSolucion !== null &&
    new Date(ticket.fechaObjetivoSolucion).getTime() <= Date.now();
  const esSinAsignar = (ticket: Ticket) => !CERRADOS.has(ticket.estado) && !ticket.responsableNombre;
  const cuenta = {
    mios: tickets.filter(esMio).length,
    vencidos: tickets.filter(esVencido).length,
    'sin-asignar': tickets.filter(esSinAsignar).length,
  };
  const visibles = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    const base =
      ver === 'vencidos'
        ? tickets.filter(esVencido)
        : ver === 'sin-asignar'
          ? tickets.filter(esSinAsignar)
          : ver === 'mios'
            ? tickets.filter(esMio)
            : tickets;
    const filtrados = !q
      ? base
      : base.filter(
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
    if (!orden) return filtrados;
    const valor = (ticket: Ticket): string | number => {
      switch (orden.columna) {
        case 'numero':
          return ticket.numero;
        case 'titulo':
          return ticket.titulo.toLowerCase();
        case 'categoria':
          return (ticket.categoria ?? '').toLowerCase();
        case 'nivel':
          return ticket.nivel;
        case 'responsable':
          return (ticket.responsableNombre ?? '').toLowerCase();
        case 'ans':
          return ticket.fechaObjetivoSolucion ? new Date(ticket.fechaObjetivoSolucion).getTime() : Infinity;
        default:
          return etiquetaEstado(ticket.estado, ticket.estadoNombre).toLowerCase();
      }
    };
    const factor = orden.sentido === 'asc' ? 1 : -1;
    return [...filtrados].sort((a, b) => {
      const x = valor(a);
      const y = valor(b);
      return (x < y ? -1 : x > y ? 1 : 0) * factor;
    });
  }, [tickets, busqueda, ver, orden, sesion?.id]);

  const hayFiltros = Boolean(estado || nivel || canal || busqueda.trim());

  function encabezado(columna: Columna, texto: string) {
    const activo = orden?.columna === columna;
    return (
      <th key={columna} aria-sort={activo ? (orden?.sentido === 'asc' ? 'ascending' : 'descending') : 'none'}>
        <button type="button" className="th-orden" onClick={() => ordenarPor(columna)}>
          {texto}
          <span className="th-flecha" aria-hidden="true">
            {activo ? (orden?.sentido === 'asc' ? '▲' : '▼') : '↕'}
          </span>
        </button>
      </th>
    );
  }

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
        {hayFiltros && <Button onClick={limpiarFiltros}>Limpiar</Button>}
      </div>

      <div className="filtros-rapidos" role="group" aria-label="Ver rápido">
        {RAPIDOS.map((opcion) => {
          const activo = (ver ?? '') === opcion.valor;
          const numero = opcion.valor ? cuenta[opcion.valor] : tickets.length;
          return (
            <button
              key={opcion.valor || 'todos'}
              type="button"
              className={`filtro-chip${activo ? ' filtro-chip-activo' : ''}`}
              aria-pressed={activo}
              onClick={() => elegirRapido(opcion.valor)}
            >
              {opcion.texto}
              <span className="filtro-chip-numero">{numero}</span>
            </button>
          );
        })}
      </div>

      <article className="tabla-caja">
        {cargando && tickets.length === 0 && <TablaCargando columnas={6} />}
        {!cargando && visibles.length === 0 && (
          <PantallaVacia
            titulo={hayFiltros || ver ? 'No hay casos con estos filtros' : 'Todavía no hay tickets'}
            texto={hayFiltros || ver ? 'Prueba limpiar la búsqueda y los filtros.' : undefined}
            accion={
              hayFiltros || ver
                ? {
                    texto: 'Limpiar filtros',
                    alPulsar: () => {
                      limpiarFiltros();
                      elegirRapido('');
                    },
                  }
                : puedeCrear
                  ? { texto: '+ Nuevo ticket', alPulsar: () => navigate('/tickets/nuevo') }
                  : undefined
            }
          />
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
                  {encabezado('numero', 'Ticket')}
                  {encabezado('titulo', 'Asunto')}
                  {veEmpresa && <th>Empresa</th>}
                  {encabezado('categoria', 'Categoría')}
                  {encabezado('nivel', 'Nivel')}
                  <th>Canal</th>
                  {encabezado('responsable', 'Responsable')}
                  {encabezado('ans', 'ANS')}
                  {encabezado('estado', 'Estado')}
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
                    {veEmpresa && (
                      <td className="c-empresa" data-etiqueta="Empresa">
                        {ticket.empresa ? (
                          <span className={ticket.empresaExterna ? 'chip chip-info chip-empresa' : 'celda-empresa'}>
                            {ticket.empresa}
                          </span>
                        ) : (
                          '—'
                        )}
                      </td>
                    )}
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
