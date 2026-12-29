import { Button, Checkbox, Input, Select } from 'antd';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useAlerta } from '../ui/alerta';
import { Link, useNavigate, useOutletContext, useSearchParams } from 'react-router-dom';
import { ErrorHttp, type Sesion, api } from '../api/http';
import { useTiempoReal } from '../api/tiempo-real';
import { ETIQUETA_ESTADO, claseAns, claseEstado, claseNivel, etiquetaEstado, restanteAns } from '../ui/etiquetas';
import { marcaTecnicoPedido, quienAtiende } from '../ui/asis';
import { useToasts } from '../ui/Toasts';
import { useCancelarTickets } from '../components/CancelarTicketsModal';
import { estaEnAtencion } from '../ui/gestion-ticket';
import { PantallaVacia } from '../components/PantallaVacia';
import { useEmpresaActiva } from '../ui/empresa-activa';
import { TablaCargando } from '../components/TablaCargando';
import { PiePaginas } from '../components/PiePaginas';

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

/** Vistas que abren los contadores del inicio. */
const VISTAS_INICIO: Record<string, string> = {
  abiertos: 'Abiertos',
  escalados: 'En N2 / N3',
  'piden-tecnico': 'Esperan un técnico',
  confirmar: 'Esperan confirmación',
  asignados: 'Asignados a mí',
  'asignados-vencidos': 'Mis vencidos',
  'asignados-por-vencer': 'Vencen en 24 horas',
  proximos: 'Próximos a vencer',
};

const POR_PAGINA = 20;

type Filtros = { estado?: string; nivel?: string; canal?: string; q: string };
type Conteos = { todos: number; mios: number; vencidos: number; 'sin-asignar': number; abiertos: number };
type Pagina = { items: Ticket[]; total?: number; pagina?: number; conteos?: Conteos };
const SIN_CONTEOS: Conteos = { todos: 0, mios: 0, vencidos: 0, 'sin-asignar': 0, abiertos: 0 };

export function TicketsPage() {
  const sesion = useOutletContext<Sesion | null>();
  const navigate = useNavigate();
  const { mostrar } = useToasts();
  const { on } = useTiempoReal();
  const [params, setParams] = useSearchParams();
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const alertar = useAlerta();
  const guardado = useMemo(() => leerGuardado(sesion?.id), [sesion?.id]);
  // Acceso directo desde el inicio: «?ver=vencidos» o «?ver=sin-asignar».
  const verParam = params.get('ver');
  const vistaInicio = verParam && Object.hasOwn(VISTAS_INICIO, verParam) ? VISTAS_INICIO[verParam] : undefined;
  const ver =
    verParam === 'vencidos' || verParam === 'sin-asignar' || verParam === 'mios' || vistaInicio ? verParam : null;
  // Al llegar desde el inicio se ven todos los casos de ese aviso, sin filtros guardados.
  const [inicial] = useState<Filtros>(() =>
    ver || params.get('q')
      ? { q: params.get('q') ?? '' }
      : { estado: guardado.estado, nivel: guardado.nivel, canal: guardado.canal, q: '' },
  );
  const [estado, setEstado] = useState<string | undefined>(inicial.estado);
  const [nivel, setNivel] = useState<string | undefined>(inicial.nivel);
  const [canal, setCanal] = useState<string | undefined>(inicial.canal);
  const [orden, setOrden] = useState<Orden>(guardado.orden ?? null);
  const [cargando, setCargando] = useState(true);
  const [busqueda, setBusqueda] = useState(inicial.q);
  const [aplicados, setAplicados] = useState<Filtros>(inicial);
  const [pagina, setPagina] = useState(1);
  const [total, setTotal] = useState(0);
  const [conteos, setConteos] = useState<Conteos>(SIN_CONTEOS);
  const [recarga, setRecarga] = useState(0);
  const ultimaConsulta = useRef(0);
  const veBandejaMesa = Boolean(sesion?.permisos.includes('tickets.ver_sede'));
  // El personal del grupo ve de qué empresa es cada caso (las empresas externas incluidas).
  const veEmpresa = veBandejaMesa && !sesion?.externa;
  const puedeCancelar = Boolean(sesion?.permisos.includes('tickets.cancelar'));
  const [marcados, setMarcados] = useState<string[]>([]);
  const { sedeId: sedeActiva, empresaCod } = useEmpresaActiva();
  const { pedirCancelar, ventana } = useCancelarTickets(() => {
    setMarcados([]);
    setRecarga((n) => n + 1);
  });

  const qUrl = params.get('q');
  useEffect(() => {
    if (qUrl === null) return;
    setBusqueda(qUrl);
    setAplicados((actual) => (actual.q === qUrl ? actual : { ...actual, q: qUrl }));
  }, [qUrl]);

  // La búsqueda se hace en el servidor un momento después de escribir.
  useEffect(() => {
    const texto = busqueda.trim();
    if (texto === aplicados.q.trim()) return;
    const espera = window.setTimeout(() => setAplicados((actual) => ({ ...actual, q: texto })), 400);
    return () => window.clearTimeout(espera);
  }, [busqueda, aplicados.q]);

  // Cada cambio de filtros vuelve a la primera página.
  const clave = JSON.stringify([aplicados, ver, orden, sedeActiva, empresaCod]);
  const claveAnterior = useRef(clave);
  useEffect(() => {
    if (claveAnterior.current !== clave) {
      claveAnterior.current = clave;
      if (pagina !== 1) {
        setPagina(1);
        return;
      }
    }
    const consulta = new URLSearchParams({ pagina: String(pagina), limit: String(POR_PAGINA) });
    if (aplicados.estado) consulta.set('estado', aplicados.estado);
    if (aplicados.nivel) consulta.set('nivel', aplicados.nivel);
    if (aplicados.canal) consulta.set('canal', aplicados.canal);
    if (aplicados.q.trim()) consulta.set('q', aplicados.q.trim());
    if (ver) consulta.set('ver', ver);
    if (orden) {
      consulta.set('orden', orden.columna);
      consulta.set('sentido', orden.sentido);
    }
    if (sedeActiva) consulta.set('sedeId', sedeActiva);
    if (empresaCod) consulta.set('empresaCod', empresaCod);
    const numero = ++ultimaConsulta.current;
    setCargando(true);
    api<Pagina>(`/api/tickets?${consulta.toString()}`)
      .then((cuerpo) => {
        if (numero !== ultimaConsulta.current) return;
        setTickets(cuerpo.items);
        setTotal(cuerpo.total ?? cuerpo.items.length);
        setConteos(cuerpo.conteos ?? SIN_CONTEOS);
        if (cuerpo.pagina && cuerpo.pagina !== pagina) setPagina(cuerpo.pagina);
        setMarcados((actual) =>
          actual.filter((id) => cuerpo.items.some((ticket) => ticket.id === id && estaEnAtencion(ticket.estado))),
        );
      })
      .catch((error: unknown) => {
        if (numero !== ultimaConsulta.current) return;
        alertar(error instanceof ErrorHttp ? error.message : 'No se pudieron cargar los casos.');
      })
      .finally(() => {
        if (numero === ultimaConsulta.current) setCargando(false);
      });
  }, [clave, pagina, recarga]);

  function recordar(filtros: Filtros, nuevoOrden: Orden) {
    guardar(sesion?.id, { estado: filtros.estado, nivel: filtros.nivel, canal: filtros.canal, orden: nuevoOrden });
  }

  function filtrar() {
    const nuevos = { estado, nivel, canal, q: busqueda.trim() };
    recordar(nuevos, orden);
    setAplicados(nuevos);
    setRecarga((n) => n + 1);
  }

  function ordenarPor(columna: Columna) {
    const siguiente: Orden =
      orden?.columna !== columna
        ? { columna, sentido: 'asc' }
        : orden.sentido === 'asc'
          ? { columna, sentido: 'desc' }
          : null;
    setOrden(siguiente);
    recordar(aplicados, siguiente);
  }

  function limpiarFiltros() {
    setEstado(undefined);
    setNivel(undefined);
    setCanal(undefined);
    setBusqueda('');
    setAplicados({ q: '' });
    guardar(sesion?.id, { orden });
    setParams({});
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
      setRecarga((n) => n + 1);
      mostrar({
        titulo: `Nuevo ticket ${payload.numero}`,
        cuerpo: payload.titulo ?? 'Caso creado',
        href: `/tickets/${payload.id}`,
      });
    }) as (...args: never[]) => void);
  }, [veBandejaMesa, mostrar, on]);

  const visibles = tickets;
  // Solo se cancela lo que sigue en curso.
  const cancelables = puedeCancelar ? tickets.filter((ticket) => estaEnAtencion(ticket.estado)) : [];
  const conMarca = cancelables.length > 0;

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

  const abiertos = conteos.abiertos;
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
          onPressEnter={filtrar}
        />
        <Select
          allowClear
          placeholder="Estado"
          style={{ width: 170 }}
          value={estado}
          onChange={setEstado}
          options={Object.entries(ETIQUETA_ESTADO)
            .filter(([value]) => value !== 'CANCELADO' || puedeCancelar)
            .map(([value, label]) => ({ value, label }))}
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
        <Button type="primary" onClick={filtrar}>
          Filtrar
        </Button>
        {hayFiltros && <Button onClick={limpiarFiltros}>Limpiar</Button>}
      </div>

      <div className="filtros-rapidos" role="group" aria-label="Ver rápido">
        {RAPIDOS.map((opcion) => {
          const activo = (ver ?? '') === opcion.valor;
          const numero = conteos[opcion.valor || 'todos'];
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
        {vistaInicio && (
          <button type="button" className="filtro-chip filtro-chip-activo" aria-pressed onClick={() => elegirRapido('')}>
            {vistaInicio}
            <span className="filtro-chip-numero">{total}</span>
          </button>
        )}
      </div>

      <article className="tabla-caja">
        {cargando && tickets.length === 0 && <TablaCargando columnas={6} />}
        {!cargando && visibles.length === 0 && (
          <PantallaVacia
            titulo={hayFiltros || ver ? 'No hay casos con estos filtros' : 'Todavía no hay tickets'}
            texto={hayFiltros || ver ? 'Prueba limpiar la búsqueda y los filtros.' : undefined}
            accion={
              hayFiltros || ver
                ? { texto: 'Limpiar filtros', alPulsar: limpiarFiltros }
                : puedeCrear
                  ? { texto: '+ Nuevo ticket', alPulsar: () => navigate('/tickets/nuevo') }
                  : undefined
            }
          />
        )}
        {conMarca && (
          <div className="cancelar-barra">
            <Button danger disabled={marcados.length === 0} onClick={() => pedirCancelar(marcados)}>
              Cancelar seleccionados{marcados.length > 0 ? ` (${marcados.length})` : ''}
            </Button>
          </div>
        )}
        {visibles.length > 0 && (
          <div className="tabla-scroll">
            <table className="tabla-sis tabla-tarjetas">
              <thead>
                <tr>
                  {conMarca && (
                    <th className="celda-marca">
                      <Checkbox
                        aria-label="Marcar todos"
                        checked={marcados.length > 0 && marcados.length === cancelables.length}
                        indeterminate={marcados.length > 0 && marcados.length < cancelables.length}
                        onChange={(evento) =>
                          setMarcados(evento.target.checked ? cancelables.map((ticket) => ticket.id) : [])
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
                    {conMarca && (
                      <td className="celda-marca" onClick={(evento) => evento.stopPropagation()}>
                        <Checkbox
                          aria-label={`Marcar ${ticket.numero}`}
                          disabled={!estaEnAtencion(ticket.estado)}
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
                          <span className="celda-empresa" title={ticket.empresa}>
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
          <PiePaginas pagina={pagina} porPagina={POR_PAGINA} total={total} alCambiar={setPagina} />
        )}
      </article>
      {ventana}
    </section>
  );
}
