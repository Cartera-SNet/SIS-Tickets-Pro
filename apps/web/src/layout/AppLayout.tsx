import { EmpresaActivaProvider, SelectorEmpresaActiva, useEmpresaActiva } from '../ui/empresa-activa';
import {
  BellOutlined,
  BookOutlined,
  CalendarOutlined,
  CloseOutlined,
  AudioMutedOutlined,
  MenuOutlined,
  MoonOutlined,
  SoundOutlined,
  SunOutlined,
  DashboardOutlined,
  DatabaseOutlined,
  FileDoneOutlined,
  FileAddOutlined,
  InboxOutlined,
  SearchOutlined,
  QuestionCircleOutlined,
  TeamOutlined,
  SettingOutlined,
  UnorderedListOutlined,
} from '@ant-design/icons';
import { Avatar, Badge, Button, Input, Layout, Menu } from 'antd';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Outlet, useLocation, useNavigate, useOutletContext } from 'react-router-dom';
import { api, obtenerJson, type Sesion } from '../api/http';
import { useTiempoReal } from '../api/tiempo-real';
import { MarcaSis } from '../components/MarcaSis';
import { ChatAsistente } from '../components/ChatAsistente';
import { ModalTitulos, type TicketSinTitulo } from '../components/ModalTitulos';
import { IconoAsistente } from '../components/IconoAsistente';
import { SaludoAsistente } from '../components/SaludoAsistente';
import { px, useEscala } from '../ui/escala';
import { cambiarTema, useTemaColor } from '../ui/tema-color';
import { useLogoEmpresa } from '../lib/logo-empresa';
import { menuVisible, rutaPermitida } from '../navigation';
import { useAvisoModal } from '../ui/AvisoModal';
import { AvisosIngreso, type AvisoPendiente } from '../ui/AvisosIngreso';
import { enlaceDeNotificacion, etiquetaDeEnlace } from '../ui/notificacion-enlace';
import { cambiarSonido, useSonido } from '../ui/sonido';
import { tocarTimbreNotificacion } from '../ui/timbre';
import { empresaDeSesion } from '../ui/empresa';

const { Header, Sider, Content } = Layout;

const ICONOS: Record<string, ReactNode> = {
  '/': <DashboardOutlined />,
  '/tickets': <UnorderedListOutlined />,
  '/tickets/nuevo': <FileAddOutlined />,
  '/inventario': <DatabaseOutlined />,
  '/preventivo': <CalendarOutlined />,
  '/actas': <FileDoneOutlined />,
  '/notificaciones': <BellOutlined />,
  '/conocimiento': <BookOutlined />,
  '/reportes': <InboxOutlined />,
  '/mi-empresa': <TeamOutlined />,
  '/configuracion': <SettingOutlined />,
  '/manual': <QuestionCircleOutlined />,
};

const ETIQUETA_ROL: Record<string, string> = {
  SOLICITANTE: 'Solicitante',
  TECNICO: 'Técnico',
  ADMINISTRADOR: 'Administrador',
};

/** Junto al nombre: la empresa de la persona, o una lista para cambiar de empresa si tiene varias. */
function EmpresaDeLaCabecera({ sesion }: { sesion: Sesion }) {
  const { opciones } = useEmpresaActiva();
  if (opciones.length > 1) return <SelectorEmpresaActiva rol={sesion.rol} />;
  if (sesion.rol === 'ADMINISTRADOR' && !sesion.externa) return <>Todas las empresas</>;
  return <>{empresaDeSesion(sesion) || 'Sin sede'}</>;
}

/** En el celular el nombre no se ve en la cabecera: la lista de empresas sale arriba de la pantalla. */
function FilaEmpresaMovil({ rol }: { rol: string }) {
  const { opciones } = useEmpresaActiva();
  if (opciones.length < 2) return null;
  return (
    <div className="empresa-movil">
      <span>Empresa</span>
      <SelectorEmpresaActiva rol={rol} className="selector-empresa selector-empresa-movil" />
    </div>
  );
}

const CLAVE_AVISOS_INGRESO = 'sis:avisos-ingreso:';
/** Los avisos de mensajes los maneja el chat; los demás se anuncian aunque la pantalla no estuviera conectada. */
const ES_AVISO_DE_MENSAJE = /^(Mensajes?|Evidencias?) /i;
/** Un aviso que lleva más de este tiempo sin leer ya no se anuncia solo: queda en la campana. */
const VIGENCIA_ANUNCIO_MS = 12 * 60 * 60 * 1000;

export function AppLayout() {
  const navigate = useNavigate();
  const location = useLocation();
  const sesion = useOutletContext<Sesion | null>();
  const { notificar } = useAvisoModal();
  const { on, chatEnFocoId, conectado } = useTiempoReal();
  const [enVivo, setEnVivo] = useState(false);
  const [busqueda, setBusqueda] = useState('');
  const [chatAbierto, setChatAbierto] = useState(false);
  // En pantallas pequeñas el menú es un panel que se abre con el botón de las tres rayas.
  const [colapsado, setColapsado] = useState(false);
  const [esMovil, setEsMovil] = useState(false);
  const [noLeidas, setNoLeidas] = useState(0);
  // Avisos sin leer que llegan al ingresar: esperan su turno (nombre, títulos) y salen juntos en una sola ventana.
  const [pendientesIngreso, setPendientesIngreso] = useState<AvisoPendiente[] | null>(null);
  const [listaIngreso, setListaIngreso] = useState<AvisoPendiente[] | null>(null);
  const [sinTitulo, setSinTitulo] = useState<TicketSinTitulo[]>([]);
  const [tituloRevisado, setTituloRevisado] = useState(false);
  const [recarga, setRecarga] = useState(0);
  const anunciadasRef = useRef(new Set<string>());
  const chatAbiertoRef = useRef(false);
  const chatEnFocoRef = useRef<string | null>(null);
  const rutaRef = useRef(location.pathname);
  const sesionRef = useRef(sesion);
  sesionRef.current = sesion;
  const sonido = useSonido();
  chatAbiertoRef.current = chatAbierto;
  chatEnFocoRef.current = chatEnFocoId;
  rutaRef.current = location.pathname;

  const logoEmpresa = useLogoEmpresa(sesion?.sedeNombre);
  useEffect(() => {
    if (esMovil) setColapsado(true);
  }, [location.pathname, esMovil]);

  useEffect(() => {
    const abrir = () => setChatAbierto(true);
    window.addEventListener('sis:abrir-asis', abrir);
    return () => window.removeEventListener('sis:abrir-asis', abrir);
  }, []);
  const tema = useTemaColor();
  const escala = useEscala();
  const iniciales = (sesion?.nombre ?? 'IN')
    .split(' ')
    .slice(0, 2)
    .map((parte) => parte[0])
    .join('')
    .toUpperCase();
  const esMesa = sesion?.rol === 'TECNICO' || sesion?.rol === 'ADMINISTRADOR';
  // Los solicitantes no abren a ASIS por su cuenta: ASIS los atiende dentro de su ticket.
  const esSolicitante = sesion?.rol === 'SOLICITANTE';

  useEffect(() => {
    let activo = true;
    const consultar = () => {
      obtenerJson<{ estado: string }>('/health')
        .then((cuerpo) => {
          if (activo) {
            setEnVivo(cuerpo.estado === 'ok');
          }
        })
        .catch(() => {
          if (activo) {
            setEnVivo(false);
          }
        });
    };
    consultar();
    const reloj = window.setInterval(consultar, 15000);
    return () => {
      activo = false;
      window.clearInterval(reloj);
    };
  }, []);

  useEffect(() => {
    setEnVivo((prev) => prev || conectado);
  }, [conectado]);

  useEffect(() => {
    if (!sesion?.id) {
      return;
    }
    // Cada notificación del servidor (la misma que llega a la campana) sale en un modal con timbre.
    const offNotificacion = on('notificacion', ((payload: {
      id?: string;
      evento?: string;
      titulo?: string;
      cuerpo?: string;
      enlace?: string;
      ticketId?: string;
    }) => {
      setNoLeidas((n) => n + 1);
      if (payload.id) {
        anunciadasRef.current.add(payload.id);
      }
      if (sesionRef.current?.faltaNombre) {
        return;
      }
      // Los mensajes y evidencias abren el chat del ticket; lo demás abre el ticket.
      const esMensaje = /^(Mensaje|Evidencia) /i.test(payload.titulo ?? '');
      const href = payload.ticketId
        ? esMensaje
          ? `/tickets/${payload.ticketId}?tab=hilo`
          : `/tickets/${payload.ticketId}`
        : (payload.enlace ?? '/notificaciones');
      // Si ya estás mirando el chat de ese ticket, no hace falta interrumpirte.
      if (
        esMensaje &&
        document.visibilityState === 'visible' &&
        (chatAbiertoRef.current || (payload.ticketId && chatEnFocoRef.current === payload.ticketId))
      ) {
        return;
      }
      notificar({
        id: payload.id ? `n-${payload.id}` : undefined,
        evento: payload.evento,
        titulo: payload.titulo ?? 'Notificación',
        cuerpo: payload.cuerpo,
        href,
        accion: esMensaje
          ? 'Responder'
          : payload.ticketId
            ? 'Abrir ticket'
            : href.startsWith('/configuracion/usuarios') || href.startsWith('/mi-empresa')
              ? 'Asignar rol'
              : 'Abrir',
      });
    }) as (...args: never[]) => void);
    const offPendientes = on('pendientes', ((lista: AvisoPendiente[]) => {
      if (Array.isArray(lista) && lista.length) {
        setNoLeidas((n) => Math.max(n, lista.length));
        // Una vez por sesión: al recargar o reconectar no se vuelve a mostrar.
        try {
          if (window.sessionStorage.getItem(`${CLAVE_AVISOS_INGRESO}${sesionRef.current?.id}`)) {
            return;
          }
        } catch {
          // Sin almacenamiento: se muestra igual.
        }
        setPendientesIngreso(lista);
      }
    }) as (...args: never[]) => void);
    return () => {
      offNotificacion();
      offPendientes();
    };
  }, [sesion?.id, notificar, on]);

  // La campana y el modal siempre se ponen al día con el servidor: así no se pierde un aviso si la pantalla
  // estaba desconectada un momento (al volver a la pestaña, al reconectar y cada minuto).
  const sincronizarAvisos = useCallback(
    async (modo: 'contar' | 'ingreso' | 'anunciar') => {
      const actual = sesionRef.current;
      if (!actual?.id) {
        return;
      }
      let cuerpo: { total: number; items: AvisoPendiente[] };
      try {
        cuerpo = await api<{ total: number; items: AvisoPendiente[] }>('/api/notificaciones/sin-leer');
      } catch {
        return;
      }
      setNoLeidas(cuerpo.total);
      if (actual.faltaNombre || modo === 'contar') {
        return;
      }
      let yaEntro = false;
      try {
        yaEntro = Boolean(window.sessionStorage.getItem(`${CLAVE_AVISOS_INGRESO}${actual.id}`));
      } catch {
        // Sin almacenamiento: se trata como ingreso nuevo.
      }
      if (modo === 'ingreso') {
        if (!yaEntro && cuerpo.items.length) {
          setPendientesIngreso(cuerpo.items);
        }
        return;
      }
      if (!yaEntro) {
        return;
      }
      const ahora = Date.now();
      const nuevos = cuerpo.items.filter((aviso) => {
        if (anunciadasRef.current.has(aviso.id)) {
          return false;
        }
        anunciadasRef.current.add(aviso.id);
        const reciente = !aviso.fecha || ahora - new Date(aviso.fecha).getTime() < VIGENCIA_ANUNCIO_MS;
        const esMensaje = ES_AVISO_DE_MENSAJE.test(aviso.titulo) || /^msg:/.test(aviso.evento ?? '');
        return reciente && !esMensaje;
      });
      if (nuevos.length === 1) {
        const aviso = nuevos[0]!;
        const href = enlaceDeNotificacion(aviso) ?? '/notificaciones';
        notificar({
          id: `n-${aviso.id}`,
          evento: aviso.evento,
          titulo: aviso.titulo,
          cuerpo: aviso.cuerpo,
          href,
          accion: etiquetaDeEnlace(href),
          alAbrir: () => marcarLeidaRef.current(aviso.id),
        });
      } else if (nuevos.length > 1) {
        setListaIngreso(nuevos);
      }
    },
    [notificar],
  );

  useEffect(() => {
    if (!sesion?.id) {
      return undefined;
    }
    void sincronizarAvisos('ingreso');
    const alVolver = () => {
      if (document.visibilityState === 'visible') void sincronizarAvisos('anunciar');
    };
    document.addEventListener('visibilitychange', alVolver);
    const reloj = window.setInterval(alVolver, 60_000);
    return () => {
      document.removeEventListener('visibilitychange', alVolver);
      window.clearInterval(reloj);
    };
  }, [sesion?.id, sincronizarAvisos]);

  // Al reconectar el tiempo real se revisa lo que pasó mientras estuvo caído.
  const estuvoConectado = useRef(false);
  useEffect(() => {
    if (!conectado) {
      return;
    }
    if (estuvoConectado.current) {
      void sincronizarAvisos('anunciar');
    }
    estuvoConectado.current = true;
  }, [conectado, sincronizarAvisos]);

  // Al cambiar de pantalla se actualiza el contador (por si se leyó algo en la página de notificaciones).
  useEffect(() => {
    void sincronizarAvisos('contar');
  }, [location.pathname, sincronizarAvisos]);

  const revisarTitulos = useCallback(() => {
    return api<{ items: TicketSinTitulo[] }>('/api/tickets/sin-titulo')
      .then((cuerpo) => setSinTitulo(cuerpo.items ?? []))
      .catch(() => undefined)
      .finally(() => setTituloRevisado(true));
  }, []);

  // A quien tiene tickets sin título se le pide uno, aunque ya tenga la sesión abierta.
  useEffect(() => {
    if (!sesion?.id || sesion.faltaNombre) {
      return undefined;
    }
    if (sesion.rol !== 'SOLICITANTE') {
      setTituloRevisado(true);
      return undefined;
    }
    void revisarTitulos();
    const alVolver = () => {
      if (document.visibilityState === 'visible') void revisarTitulos();
    };
    document.addEventListener('visibilitychange', alVolver);
    return () => document.removeEventListener('visibilitychange', alVolver);
  }, [sesion?.id, sesion?.faltaNombre, sesion?.rol, revisarTitulos]);

  function marcarLeida(id: string) {
    void api(`/api/notificaciones/${id}/leida`, { method: 'POST' }).catch(() => undefined);
    setNoLeidas((n) => Math.max(0, n - 1));
  }
  const marcarLeidaRef = useRef(marcarLeida);
  marcarLeidaRef.current = marcarLeida;

  // Sale primero el nombre, luego los títulos y al final los avisos que quedaron sin leer.
  useEffect(() => {
    if (!pendientesIngreso || !sesion?.id || sesion.faltaNombre || !tituloRevisado || sinTitulo.length > 0) {
      return;
    }
    try {
      window.sessionStorage.setItem(`${CLAVE_AVISOS_INGRESO}${sesion.id}`, '1');
    } catch {
      // Sin almacenamiento: se muestra igual.
    }
    for (const aviso of pendientesIngreso) {
      anunciadasRef.current.add(aviso.id);
    }
    if (pendientesIngreso.length === 1) {
      const aviso = pendientesIngreso[0]!;
      const href = enlaceDeNotificacion(aviso) ?? '/notificaciones';
      notificar({
        id: `n-${aviso.id}`,
        evento: aviso.evento,
        titulo: aviso.titulo,
        cuerpo: aviso.cuerpo,
        href,
        accion: etiquetaDeEnlace(href),
        alAbrir: () => marcarLeida(aviso.id),
      });
    } else {
      setListaIngreso(pendientesIngreso);
    }
    setPendientesIngreso(null);
  }, [pendientesIngreso, sesion?.id, sesion?.faltaNombre, tituloRevisado, sinTitulo.length, notificar]);

  const permisosSesion = sesion?.permisos ?? [];
  const textoBuscar = permisosSesion.includes('kb.aprobar')
    ? 'Buscar tickets, actas o conocimiento…'
    : permisosSesion.includes('tickets.ver_sede')
      ? 'Buscar tickets o actas…'
      : 'Buscar en mis tickets…';

  function buscar() {
    const texto = busqueda.trim();
    if (!texto) {
      navigate('/tickets');
      return;
    }
    navigate(`/tickets?q=${encodeURIComponent(texto)}`);
  }

  return (
    <EmpresaActivaProvider sesion={sesion}>
      <Layout className="shell-app">
        <a className="saltar" href="#contenido">
          Saltar al contenido
        </a>
        <Sider
          className="sider-app"
          breakpoint="lg"
          collapsedWidth={0}
          collapsed={colapsado}
          trigger={null}
          onBreakpoint={(pequena) => {
            setEsMovil(pequena);
            setColapsado(pequena);
          }}
          width={px(232, escala)}
        >
          <div className="sider-cuerpo">
            <MarcaSis lema="Soporte de hardware, redes y apps básicas" />
            {esMovil && (
              <form
                className="sider-buscar"
                onSubmit={(evento) => {
                  evento.preventDefault();
                  setColapsado(true);
                  buscar();
                }}
              >
                <Input
                  allowClear
                  prefix={<SearchOutlined />}
                  placeholder={textoBuscar}
                  value={busqueda}
                  onChange={(evento) => setBusqueda(evento.target.value)}
                  aria-label="Buscar"
                />
              </form>
            )}
            <Menu
              mode="inline"
              theme="dark"
              selectedKeys={[location.pathname]}
              items={menuVisible(sesion?.permisos ?? []).map((item) => ({
                key: item.ruta,
                icon: ICONOS[item.ruta],
                label: item.etiqueta,
              }))}
              onClick={({ key }) => navigate(key)}
            />
            <div className="sider-pie">
              <span className={enVivo || conectado ? 'punto punto-ok' : 'punto'} aria-hidden="true" />
              <div>
                <strong>{enVivo || conectado ? 'Sistema en vivo' : 'Sin conexión'}</strong>
                <small>{empresaDeSesion(sesion) || 'Sin sede asignada'}</small>
              </div>
            </div>
          </div>
        </Sider>
        {esMovil && !colapsado && <div className="sider-fondo" onClick={() => setColapsado(true)} aria-hidden="true" />}
        <Layout className="shell-principal">
          <Header className="cabecera-app">
            <Button
              type="text"
              className="cabecera-icono cabecera-menu"
              aria-label={colapsado ? 'Abrir el menú' : 'Cerrar el menú'}
              icon={<MenuOutlined style={{ fontSize: 18 }} />}
              onClick={() => setColapsado((valor) => !valor)}
            />
            <form
              className="cabecera-buscar"
              onSubmit={(evento) => {
                evento.preventDefault();
                buscar();
              }}
            >
              <Input
                allowClear
                prefix={<SearchOutlined />}
                placeholder={textoBuscar}
                value={busqueda}
                onChange={(evento) => setBusqueda(evento.target.value)}
                aria-label="Buscar"
              />
            </form>
            <div className="cabecera-acciones">
              <div className="en-vivo solo-movil">
                <span className={enVivo || conectado ? 'punto punto-ok' : 'punto'} aria-hidden="true" />
                <span>{enVivo || conectado ? 'En vivo' : 'Sin conexión'}</span>
              </div>
              <Button
                type="text"
                className="cabecera-icono"
                aria-label={tema === 'claro' ? 'Cambiar a modo oscuro' : 'Cambiar a modo claro'}
                title={tema === 'claro' ? 'Cambiar a modo oscuro' : 'Cambiar a modo claro'}
                icon={
                  tema === 'claro' ? (
                    <MoonOutlined style={{ fontSize: 18 }} />
                  ) : (
                    <SunOutlined style={{ fontSize: 18 }} />
                  )
                }
                onClick={() => cambiarTema(tema === 'claro' ? 'oscuro' : 'claro')}
              />
              <Button
                type="text"
                className="cabecera-icono"
                aria-label={sonido ? 'Silenciar el sonido de los avisos' : 'Activar el sonido de los avisos'}
                title={
                  sonido
                    ? 'Sonido de avisos activado (clic para silenciar)'
                    : 'Sonido de avisos silenciado (clic para activar)'
                }
                icon={
                  sonido ? <SoundOutlined style={{ fontSize: 18 }} /> : <AudioMutedOutlined style={{ fontSize: 18 }} />
                }
                onClick={() => {
                  cambiarSonido(!sonido);
                  if (!sonido) {
                    tocarTimbreNotificacion(true);
                  }
                }}
              />
              <Badge count={noLeidas} showZero={false}>
                <Button
                  type="text"
                  className="cabecera-icono"
                  aria-label="Notificaciones"
                  icon={<BellOutlined style={{ fontSize: 18 }} />}
                  onClick={() => navigate('/notificaciones')}
                />
              </Badge>
              {logoEmpresa && (
                <img
                  className="cabecera-logo-empresa"
                  src={logoEmpresa}
                  alt={`Logo de ${sesion?.sedeNombre ?? 'la empresa'}`}
                />
              )}
              <div className="quien-chip">
                <Avatar style={{ background: '#14a3a3' }}>{iniciales}</Avatar>
                <div className="quien">
                  <strong>{sesion?.nombre ?? 'Invitado'}</strong>
                  <span className="quien-linea">
                    {sesion
                      ? `${ETIQUETA_ROL[sesion.rol] ?? sesion.rol}${sesion.externa ? ' · Externa' : ''} · `
                      : 'Sin sesión · Sin sede'}
                    {sesion && <EmpresaDeLaCabecera sesion={sesion} />}
                  </span>
                </div>
              </div>
              <Button
                onClick={() => {
                  try {
                    for (const clave of Object.keys(window.sessionStorage)) {
                      if (clave.startsWith(CLAVE_AVISOS_INGRESO)) window.sessionStorage.removeItem(clave);
                    }
                  } catch {
                    // Sin almacenamiento: no hay nada que limpiar.
                  }
                  void api('/api/auth/logout', { method: 'POST' }).finally(() => navigate('/login'));
                }}
              >
                Salir
              </Button>
            </div>
          </Header>
          <Content id="contenido" className="contenido-app">
            {sesion && <FilaEmpresaMovil rol={sesion.rol} />}
            {sesion && !rutaPermitida(location.pathname, sesion.permisos) ? (
              <p>Esta pantalla no está en tu rol. Tus solicitudes están en Tickets.</p>
            ) : (
              <Outlet context={sesion} key={recarga} />
            )}
          </Content>
        </Layout>

        {esSolicitante && !sesion?.faltaNombre && sinTitulo.length > 0 && (
          <ModalTitulos
            tickets={sinTitulo}
            alGuardar={(id) => {
              const quedan = sinTitulo.filter((ticket) => ticket.id !== id);
              setSinTitulo(quedan);
              // Al terminar, la pantalla abierta se vuelve a cargar para mostrar los títulos nuevos.
              if (quedan.length === 0) setRecarga((n) => n + 1);
            }}
          />
        )}

        {listaIngreso && (
          <AvisosIngreso
            avisos={listaIngreso}
            alCerrar={() => setListaIngreso(null)}
            alVerTodas={() => {
              setListaIngreso(null);
              navigate('/notificaciones');
            }}
            alMarcarTodas={() => {
              setListaIngreso(null);
              setNoLeidas(0);
              void api('/api/notificaciones/leidas-todas', { method: 'POST' }).catch(() => undefined);
            }}
            alAbrir={(aviso) => {
              marcarLeida(aviso.id);
              setListaIngreso(null);
              navigate(enlaceDeNotificacion(aviso) ?? '/notificaciones');
            }}
          />
        )}

        {sesion && !esSolicitante && (
          <ChatAsistente
            visible={chatAbierto && location.pathname !== '/agente'}
            esMesa={esMesa}
            onCerrar={() => setChatAbierto(false)}
            onSupervision={() => navigate('/agente')}
          />
        )}

        {sesion && !esSolicitante && location.pathname !== '/agente' && (
          <>
            <SaludoAsistente permitido={!chatAbierto && !sesion.faltaNombre} onAbrir={() => setChatAbierto(true)} />
            <button
              type="button"
              className={`fab-agente${chatAbierto ? ' abierto' : ''}`}
              aria-label={chatAbierto ? 'Cerrar asistente' : 'Abrir agente web AI'}
              onClick={() => setChatAbierto((valor) => !valor)}
            >
              {chatAbierto ? <CloseOutlined /> : <IconoAsistente />}
            </button>
          </>
        )}
      </Layout>
    </EmpresaActivaProvider>
  );
}
