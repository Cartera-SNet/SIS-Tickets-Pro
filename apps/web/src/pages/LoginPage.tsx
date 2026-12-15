import { type FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ErrorHttp, api, prepararCsrf } from '../api/http';
import { IconoAcceso } from '../components/IconoAcceso';
import { IngresoExterno } from '../components/IngresoExterno';
import { CLAVE_ESTADO_GOOGLE } from './GoogleRetornoPage';
import './ingreso.css';

type Servidor = { descripcion: string };
type Empresa = { cod: string; nombre: string; sede: string; servidor?: string };
type SedeLocal = { id: string; nombre: string };

/** Dos servidores pueden tener empresas con el mismo código: la clave incluye el servidor. */
const llave = (empresa: Empresa) => `${empresa.servidor ?? ''}|${empresa.cod}`;

/** Pantalla de ingreso con el mismo diseño del tablero de radicación. */
export function LoginPage() {
  const navigate = useNavigate();
  /** Google está apagado por defecto: el botón solo sale si el servidor lo activa. */
  const [googleActivo, setGoogleActivo] = useState(false);
  /** Empresas del grupo entran con Esculapio; las externas, con correo o usuario y clave propia. */
  const [externa, setExterna] = useState(false);
  const [modoCorreo, setModoCorreo] = useState(false);
  const [correoGoogle, setCorreoGoogle] = useState('');
  const [sedeGoogle, setSedeGoogle] = useState('');
  const [sedesLocales, setSedesLocales] = useState<SedeLocal[]>([]);
  const [servidores, setServidores] = useState<Servidor[]>([]);
  const [cargandoServidores, setCargandoServidores] = useState(true);
  const [servidor, setServidor] = useState('');
  const [usuario, setUsuario] = useState('');
  const [password, setPassword] = useState('');
  const [verPassword, setVerPassword] = useState(false);
  const [empresas, setEmpresas] = useState<Empresa[]>([]);
  const [empresaElegida, setEmpresaElegida] = useState('');
  const [menuAbierto, setMenuAbierto] = useState(false);
  const [filtro, setFiltro] = useState('');
  const [token, setToken] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState('');
  const listaEmpresas = useRef<HTMLDivElement>(null);

  const cargarServidores = useCallback(async () => {
    setCargandoServidores(true);
    setError('');
    try {
      await prepararCsrf();
      const cuerpo = await api<{ servidores: Servidor[] }>('/api/auth/servidores');
      setServidores(cuerpo.servidores);
      if (cuerpo.servidores.length === 1) {
        setServidor(cuerpo.servidores[0]!.descripcion);
      }
    } catch (fallo) {
      setServidores([]);
      setError(texto(fallo));
    } finally {
      setCargandoServidores(false);
    }
  }, []);

  useEffect(() => {
    void cargarServidores();
  }, [cargarServidores]);

  useEffect(() => {
    api<{ google: boolean }>('/api/auth/opciones')
      .then((opciones) => setGoogleActivo(opciones.google === true))
      .catch(() => setGoogleActivo(false));
    api<{ sedes: SedeLocal[] }>('/api/auth/catalogo')
      .then((catalogo) => setSedesLocales(catalogo.sedes ?? []))
      .catch(() => setSedesLocales([]));
  }, []);

  useEffect(() => {
    if (!menuAbierto) {
      return;
    }
    const fuera = (evento: MouseEvent) => {
      if (!listaEmpresas.current?.contains(evento.target as Node)) {
        setMenuAbierto(false);
      }
    };
    document.addEventListener('mousedown', fuera);
    return () => document.removeEventListener('mousedown', fuera);
  }, [menuAbierto]);

  async function conectar(evento: FormEvent) {
    evento.preventDefault();
    if (ocupado) return;
    if (!usuario.trim()) return setError('Ingresa tu usuario');
    if (!password) return setError('Ingresa tu contraseña');
    if (!servidor) return setError('Selecciona un servidor');
    setError('');
    setOcupado(true);
    try {
      const cuerpo = await api<{ token: string; empresas: Empresa[] }>('/api/auth/esculapio/conectar', {
        method: 'POST',
        body: {
          usuario: usuario.trim(),
          password,
          servidor,
        },
      });
      if (!cuerpo.empresas?.length || !cuerpo.token) {
        setError('El usuario no tiene empresas asociadas.');
        return;
      }
      setPassword('');
      setVerPassword(false);
      setToken(cuerpo.token);
      setEmpresas(cuerpo.empresas);
      setEmpresaElegida(cuerpo.empresas.length === 1 ? llave(cuerpo.empresas[0]!) : '');
    } catch (fallo) {
      setError(texto(fallo));
    } finally {
      setOcupado(false);
    }
  }

  async function ingresar(evento: FormEvent) {
    evento.preventDefault();
    if (ocupado) return;
    if (!empresaElegida) return setError('Selecciona una empresa');
    setError('');
    setOcupado(true);
    try {
      const elegidaAhora = empresas.find((empresa) => llave(empresa) === empresaElegida);
      await api('/api/auth/esculapio/login', {
        method: 'POST',
        body: {
          token,
          empresa: elegidaAhora?.cod ?? empresaElegida,
          ...(elegidaAhora?.servidor ? { servidor: elegidaAhora.servidor } : {}),
        },
      });
      navigate('/');
    } catch (fallo) {
      setError(texto(fallo));
    } finally {
      setOcupado(false);
    }
  }

  function volver() {
    setEmpresas([]);
    setEmpresaElegida('');
    setMenuAbierto(false);
    setToken('');
    setError('');
  }

  /**
   * Segunda vía de ingreso: solo correo + empresa. Esculapio sigue siendo la principal.
   * Google confirma la identidad; no se pide contraseña aquí.
   */
  async function entrarConCorreo(evento: FormEvent) {
    evento.preventDefault();
    if (ocupado) return;
    const correo = correoGoogle.trim().toLowerCase();
    if (!correo) return setError('Escribe tu correo');
    if (!sedeGoogle) return setError('Selecciona la empresa a la que perteneces');
    setError('');
    setOcupado(true);
    try {
      const inicio = await api<{ state: string; modo: string; url: string }>('/api/auth/google/iniciar', {
        method: 'POST',
        body: { correo, sedeId: sedeGoogle },
      });
      if (inicio.modo === 'mock') {
        const callback = await api<{ listo?: boolean; token?: string }>('/api/auth/google/callback', {
          method: 'POST',
          body: { state: inicio.state },
        });
        if (callback.listo) {
          navigate('/');
          return;
        }
        if (callback.token) {
          navigate(`/acceso?token=${encodeURIComponent(callback.token)}`);
          return;
        }
        setError('No se pudo completar el ingreso con correo.');
        return;
      }
      try {
        sessionStorage.setItem(CLAVE_ESTADO_GOOGLE, inicio.state);
      } catch {
        setError(
          'Tu navegador no permite continuar con Google (está bloqueando el almacenamiento). Prueba en otra ventana normal.',
        );
        return;
      }
      window.location.assign(inicio.url);
    } catch (fallo) {
      setError(texto(fallo));
    } finally {
      setOcupado(false);
    }
  }

  function elegir(empresa: Empresa) {
    setEmpresaElegida(llave(empresa));
    setMenuAbierto(false);
    setError('');
  }

  const enEmpresas = empresas.length > 0;
  const elegida = empresas.find((empresa) => llave(empresa) === empresaElegida);
  const variosServidores = new Set(empresas.map((empresa) => empresa.servidor ?? '')).size > 1;
  const buscado = filtro.trim().toLowerCase();
  const visibles = empresas.filter((empresa) =>
    `${empresa.cod} ${empresa.nombre} ${empresa.sede ?? ''} ${empresa.servidor ?? ''}`.toLowerCase().includes(buscado),
  );

  return (
    <main className="ing-pagina">
      <div className="ing-tarjeta">
        <div className="ing-cab">
          <img className="ing-logo" src="/sis-logo.png" alt="SIS · Servicios Integrales en Sistemas" />
          <h1>
            Mesa de <span>Ayuda TI</span>
          </h1>
          <p>Ingresa tus credenciales para continuar</p>
        </div>

        {error && (
          <div className="ing-error" role="alert">
            <IconoAcceso nombre="alerta" />
            <span>{error}</span>
          </div>
        )}

        {!enEmpresas && !modoCorreo && (
          <div className="ing-interruptor" role="tablist" aria-label="Tipo de empresa">
            <button
              type="button"
              role="tab"
              aria-selected={!externa}
              className={!externa ? 'activo' : undefined}
              disabled={ocupado}
              onClick={() => {
                setExterna(false);
                setError('');
              }}
            >
              Empresa del grupo
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={externa}
              className={externa ? 'activo' : undefined}
              disabled={ocupado}
              onClick={() => {
                setExterna(true);
                setError('');
              }}
            >
              Empresa externa
            </button>
          </div>
        )}

        {!enEmpresas && !modoCorreo && externa && <IngresoExterno alError={setError} />}

        {!enEmpresas && !modoCorreo && !externa && (
          <>
            <form onSubmit={(evento) => void conectar(evento)} noValidate>
              <div className="ing-grupo">
                <label className="ing-rotulo" htmlFor="ing-usuario">
                  <IconoAcceso nombre="usuario" />
                  Usuario
                </label>
                <div className="ing-caja">
                  <IconoAcceso nombre="usuario" className="ing-dentro" />
                  <input
                    id="ing-usuario"
                    className="ing-campo"
                    type="text"
                    placeholder="Digite su usuario"
                    autoComplete="username"
                    autoFocus
                    value={usuario}
                    disabled={ocupado}
                    onChange={(evento) => {
                      setUsuario(evento.target.value);
                      setError('');
                    }}
                  />
                </div>
              </div>
              <div className="ing-grupo">
                <label className="ing-rotulo" htmlFor="ing-password">
                  <IconoAcceso nombre="candado" />
                  Contraseña
                </label>
                <div className="ing-caja">
                  <IconoAcceso nombre="candado" className="ing-dentro" />
                  <input
                    id="ing-password"
                    className="ing-campo"
                    type={verPassword ? 'text' : 'password'}
                    placeholder="Digite su contraseña"
                    autoComplete="current-password"
                    value={password}
                    disabled={ocupado}
                    onChange={(evento) => {
                      setPassword(evento.target.value);
                      setError('');
                    }}
                  />
                  <button
                    type="button"
                    className="ing-ver"
                    aria-label={verPassword ? 'Ocultar la contraseña' : 'Mostrar la contraseña'}
                    onClick={() => setVerPassword((ver) => !ver)}
                  >
                    <IconoAcceso nombre={verPassword ? 'ojoTachado' : 'ojo'} />
                  </button>
                </div>
              </div>
              <div className="ing-grupo">
                <label className="ing-rotulo" htmlFor="ing-servidor">
                  <IconoAcceso nombre="servidor" />
                  Servidor
                </label>
                <div className="ing-caja">
                  <IconoAcceso nombre="servidor" className="ing-dentro" />
                  <select
                    id="ing-servidor"
                    className="ing-campo"
                    value={servidor}
                    disabled={ocupado || cargandoServidores}
                    onChange={(evento) => {
                      setServidor(evento.target.value);
                      setError('');
                    }}
                  >
                    <option value="">{cargandoServidores ? 'Cargando servidores…' : '— Selecciona servidor —'}</option>
                    {servidores.map((item) => (
                      <option key={item.descripcion} value={item.descripcion}>
                        {item.descripcion}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <button type="submit" className="ing-boton" disabled={ocupado || cargandoServidores}>
                {ocupado ? (
                  <span className="ing-giro" aria-label="Conectando" />
                ) : (
                  <>
                    <IconoAcceso nombre="enchufe" />
                    Conectar
                  </>
                )}
              </button>
              {!cargandoServidores && servidores.length === 0 && (
                <button type="button" className="ing-otro" onClick={() => void cargarServidores()}>
                  Volver a cargar los servidores
                </button>
              )}
            </form>

            {googleActivo && (
              <>
                <div className="ing-separador">o</div>
                <button
                  type="button"
                  className="ing-otro"
                  disabled={ocupado}
                  onClick={() => {
                    setModoCorreo(true);
                    setError('');
                  }}
                >
                  <IconoAcceso nombre="google" className="ing-google" />
                  Continuar con correo
                </button>
              </>
            )}
          </>
        )}

        {!enEmpresas && modoCorreo && googleActivo && (
          <form onSubmit={(evento) => void entrarConCorreo(evento)} noValidate>
            <p style={{ margin: '0 0 0.85rem', fontSize: '0.9rem', color: '#5d6f88' }}>
              Segunda vía de ingreso. Escribe tu correo y la empresa a la que perteneces; Google confirma tu identidad.
            </p>
            <div className="ing-grupo">
              <label className="ing-rotulo" htmlFor="ing-correo">
                <IconoAcceso nombre="google" className="ing-google" />
                Correo
              </label>
              <div className="ing-caja">
                <IconoAcceso nombre="usuario" className="ing-dentro" />
                <input
                  id="ing-correo"
                  className="ing-campo"
                  type="email"
                  placeholder="correo@empresa.com"
                  autoComplete="email"
                  autoFocus
                  value={correoGoogle}
                  disabled={ocupado}
                  onChange={(evento) => {
                    setCorreoGoogle(evento.target.value);
                    setError('');
                  }}
                />
              </div>
            </div>
            <div className="ing-grupo">
              <label className="ing-rotulo" htmlFor="ing-sede-google">
                <IconoAcceso nombre="edificio" />
                Empresa
              </label>
              <div className="ing-caja">
                <select
                  id="ing-sede-google"
                  className="ing-campo"
                  style={{ paddingLeft: '1rem' }}
                  value={sedeGoogle}
                  disabled={ocupado}
                  onChange={(evento) => {
                    setSedeGoogle(evento.target.value);
                    setError('');
                  }}
                >
                  <option value="">— Selecciona empresa —</option>
                  {sedesLocales.map((sede) => (
                    <option key={sede.id} value={sede.id}>
                      {sede.nombre}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <button type="submit" className="ing-boton" disabled={ocupado}>
              {ocupado ? (
                <span className="ing-giro" aria-label="Conectando" />
              ) : (
                <>
                  <IconoAcceso nombre="google" className="ing-google" />
                  Continuar con Google
                </>
              )}
            </button>
            <button
              type="button"
              className="ing-otro"
              style={{ marginTop: '0.6rem' }}
              disabled={ocupado}
              onClick={() => {
                setModoCorreo(false);
                setError('');
              }}
            >
              Volver a Esculapio
            </button>
          </form>
        )}

        {enEmpresas && (
          <form onSubmit={(evento) => void ingresar(evento)}>
            <div className="ing-paso">
              <div className="ing-insignia">
                <IconoAcceso nombre="listo" />
                <span>
                  {usuario.trim()}
                  {servidor ? ` @ ${servidor}` : ''}
                </span>
              </div>
              <button type="button" className="ing-enlace" onClick={volver} disabled={ocupado}>
                <IconoAcceso nombre="volver" /> Cambiar
              </button>
            </div>
            <div className="ing-grupo">
              <span className="ing-rotulo">
                <IconoAcceso nombre="edificio" />
                Empresa / IPS
              </span>
              <div
                className="ing-desplegable"
                ref={listaEmpresas}
                onKeyDown={(evento) => {
                  if (evento.key === 'Escape') setMenuAbierto(false);
                }}
              >
                <button
                  type="button"
                  className={menuAbierto ? 'ing-campo ing-elegir abierto' : 'ing-campo ing-elegir'}
                  aria-haspopup="true"
                  aria-expanded={menuAbierto}
                  disabled={ocupado}
                  onClick={() => {
                    setFiltro('');
                    setMenuAbierto((abierto) => !abierto);
                  }}
                >
                  <span className={elegida ? 'elegida' : undefined}>
                    {elegida
                      ? `${elegida.cod} — ${elegida.nombre}${variosServidores && elegida.servidor ? ` · ${elegida.servidor}` : ''}`
                      : '— Selecciona empresa —'}
                  </span>
                  <IconoAcceso nombre="abajo" />
                </button>
                {menuAbierto && (
                  <div className="ing-menu">
                    <div className="ing-buscar">
                      <input
                        type="text"
                        placeholder="Buscar empresa..."
                        autoFocus
                        value={filtro}
                        onChange={(evento) => setFiltro(evento.target.value)}
                        onKeyDown={(evento) => {
                          if (evento.key !== 'Enter') return;
                          evento.preventDefault();
                          if (visibles[0]) elegir(visibles[0]);
                        }}
                      />
                    </div>
                    <div className="ing-lista">
                      {visibles.length === 0 && <p>Sin resultados</p>}
                      {visibles.map((empresa) => (
                        <button type="button" key={llave(empresa)} onClick={() => elegir(empresa)}>
                          <span className="ing-codigo">{empresa.cod}</span>
                          <span className="ing-nombre">
                            {empresa.nombre || empresa.cod}
                            {empresa.sede ? ` · ${empresa.sede}` : ''}
                            {variosServidores && empresa.servidor ? ` · ${empresa.servidor}` : ''}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
            <button type="submit" className="ing-boton" disabled={ocupado}>
              {ocupado ? (
                <span className="ing-giro" aria-label="Ingresando" />
              ) : (
                <>
                  <IconoAcceso nombre="ingresar" />
                  Ingresar
                </>
              )}
            </button>
          </form>
        )}
      </div>
      <p className="ing-pie">© {new Date().getFullYear()} — Mesa de Ayuda TI · SIS</p>
    </main>
  );
}

function texto(error: unknown): string {
  return error instanceof ErrorHttp || error instanceof Error ? error.message : 'No se pudo completar el ingreso.';
}
