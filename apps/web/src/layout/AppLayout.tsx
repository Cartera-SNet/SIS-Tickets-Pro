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
  SettingOutlined,
  UnorderedListOutlined,
} from '@ant-design/icons';
import { Avatar, Badge, Button, Input, Layout, Menu } from 'antd';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Outlet, useLocation, useNavigate, useOutletContext } from 'react-router-dom';
import { api, obtenerJson, type Sesion } from '../api/http';
import { useTiempoReal } from '../api/tiempo-real';
import { MarcaSis } from '../components/MarcaSis';
import { ChatAsistente } from '../components/ChatAsistente';
import { IconoAsistente } from '../components/IconoAsistente';
import { SaludoAsistente } from '../components/SaludoAsistente';
import { px, useEscala } from '../ui/escala';
import { cambiarTema, useTemaColor } from '../ui/tema-color';
import { useLogoEmpresa } from '../lib/logo-empresa';
import { menuVisible, rutaPermitida } from '../navigation';
import { useAvisoModal } from '../ui/AvisoModal';
import { cambiarSonido, useSonido } from '../ui/sonido';
import { tocarTimbreNotificacion } from '../ui/timbre';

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
  '/configuracion': <SettingOutlined />,
  '/manual': <QuestionCircleOutlined />,
};

const ETIQUETA_ROL: Record<string, string> = {
  SOLICITANTE: 'Solicitante',
  TECNICO: 'Técnico',
  ADMINISTRADOR: 'Administrador',
};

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
    const offNotificacion = on(
      'notificacion',
      ((payload: { id?: string; titulo?: string; cuerpo?: string; enlace?: string; ticketId?: string }) => {
        setNoLeidas((n) => n + 1);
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
          titulo: payload.titulo ?? 'Notificación',
          cuerpo: payload.cuerpo,
          href,
          accion: esMensaje ? 'Responder' : payload.ticketId ? 'Abrir ticket' : 'Abrir',
        });
      }) as (...args: never[]) => void,
    );
    const offPendientes = on(
      'pendientes',
      ((lista: { id: string }[]) => {
        if (Array.isArray(lista) && lista.length) {
          setNoLeidas((n) => Math.max(n, lista.length));
        }
      }) as (...args: never[]) => void,
    );
    return () => {
      offNotificacion();
      offPendientes();
    };
  }, [sesion?.id, notificar, on]);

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
              <small>{sesion?.sedeNombre ?? 'Sin sede asignada'}</small>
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
              icon={tema === 'claro' ? <MoonOutlined style={{ fontSize: 18 }} /> : <SunOutlined style={{ fontSize: 18 }} />}
              onClick={() => cambiarTema(tema === 'claro' ? 'oscuro' : 'claro')}
            />
            <Button
              type="text"
              className="cabecera-icono"
              aria-label={sonido ? 'Silenciar el sonido de los avisos' : 'Activar el sonido de los avisos'}
              title={sonido ? 'Sonido de avisos activado (clic para silenciar)' : 'Sonido de avisos silenciado (clic para activar)'}
              icon={sonido ? <SoundOutlined style={{ fontSize: 18 }} /> : <AudioMutedOutlined style={{ fontSize: 18 }} />}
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
                onClick={() => {
                  setNoLeidas(0);
                  navigate('/notificaciones');
                }}
              />
            </Badge>
            {logoEmpresa && (
              <img className="cabecera-logo-empresa" src={logoEmpresa} alt={`Logo de ${sesion?.sedeNombre ?? 'la empresa'}`} />
            )}
            <div className="quien-chip">
              <Avatar style={{ background: '#14a3a3' }}>{iniciales}</Avatar>
              <div className="quien">
                <strong>{sesion?.nombre ?? 'Invitado'}</strong>
                <span>
                  {sesion
                    ? `${ETIQUETA_ROL[sesion.rol] ?? sesion.rol} · ${sesion.sedeNombre ?? 'Sin sede'}`
                    : 'Sin sesión · Sin sede'}
                </span>
              </div>
            </div>
            <Button
              type="text"
              onClick={() => {
                void api('/api/auth/logout', { method: 'POST' }).finally(() => navigate('/login'));
              }}
            >
              Salir
            </Button>
          </div>
        </Header>
        <Content id="contenido" className="contenido-app">
          {sesion && !rutaPermitida(location.pathname, sesion.permisos) ? (
            <p>Esta pantalla no está en tu rol. Tus solicitudes están en Tickets.</p>
          ) : (
            <Outlet context={sesion} />
          )}
        </Content>
      </Layout>

      {sesion && (
        <ChatAsistente
          visible={chatAbierto && location.pathname !== '/agente'}
          esMesa={esMesa}
          onCerrar={() => setChatAbierto(false)}
          onSupervision={() => navigate('/agente')}
        />
      )}

      {sesion && location.pathname !== '/agente' && (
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
  );
}
