import { type FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ErrorHttp, api, prepararCsrf } from '../api/http';
import { IconoAcceso } from '../components/IconoAcceso';
import { CLAVE_ESTADO_GOOGLE } from './GoogleRetornoPage';
import './ingreso.css';

type Servidor = { descripcion: string };
type Empresa = { cod: string; nombre: string; sede: string; servidor?: string };

/** Dos servidores pueden tener empresas con el mismo código: la clave incluye el servidor. */
const llave = (empresa: Empresa) => `${empresa.servidor ?? ''}|${empresa.cod}`;

/** Pantalla de ingreso con el mismo diseño del tablero de radicación. */
export function LoginPage() {
  const navigate = useNavigate();
  /** Google está apagado por defecto: el botón solo sale si el servidor lo activa. */
  const [googleActivo, setGoogleActivo] = useState(false);
  const [servidores, setServidores] = useState<Servidor[]>([]);
  const [cargandoServidores, setCargandoServidores] = useState(true);
  const [servidor, setServidor] = useState('');
  /** Si la persona ya es administradora no se le pide servidor: ve todos los suyos. */
  const [esAdmin, setEsAdmin] = useState(false);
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

  // Cuando ya hay usuario y contraseña se mira si es administrador; si lo es, se quita el campo «Servidor».
  const hayClave = password.length > 0;
  useEffect(() => {
    setEsAdmin(false);
    if (!usuario.trim() || !hayClave) return;
    let vigente = true;
    const espera = setTimeout(() => {
      api<{ administrador: boolean }>('/api/auth/esculapio/tipo', {
        method: 'POST',
        body: { usuario: usuario.trim() },
      })
        .then((respuesta) => vigente && setEsAdmin(respuesta.administrador))
        .catch(() => undefined);
    }, 450);
    return () => {
      vigente = false;
      clearTimeout(espera);
    };
  }, [usuario, hayClave]);

  useEffect(() => {
    api<{ google: boolean }>('/api/auth/opciones')
      .then((opciones) => setGoogleActivo(opciones.google === true))
      .catch(() => setGoogleActivo(false));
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
    if (!esAdmin && !servidor) return setError('Selecciona un servidor');
    setError('');
    setOcupado(true);
    try {
      const cuerpo = await api<{ token: string; empresas: Empresa[]; administrador?: boolean }>(
        '/api/auth/esculapio/conectar',
        {
          method: 'POST',
          body: {
            usuario: usuario.trim(),
            password,
            ...(esAdmin ? {} : { servidor }),
          },
        },
      );
      // Administrador: ya está validado, entra directo sin elegir empresa.
      if (cuerpo.administrador && cuerpo.token) {
        await api('/api/auth/esculapio/login', { method: 'POST', body: { token: cuerpo.token } });
        navigate('/');
        return;
      }
      if (!cuerpo.empresas.length || !cuerpo.token) {
        setError('El usuario no tiene empresas asociadas.');
        return;
      }
      setPassword('');
      setVerPassword(false);
      setToken(cuerpo.token);
      setEmpresas(cuerpo.empresas);
      setEmpresaElegida(cuerpo.empresas.length === 1 ? llave(cuerpo.empresas[0]!) : '');
      // Los administradores entran directo, sin elegir empresa.
      if (esAdmin) {
        try {
          await api('/api/auth/esculapio/login', { method: 'POST', body: { token: cuerpo.token } });
          navigate('/');
          return;
        } catch {
          // Si no se pudo entrar así, queda el paso normal de elegir empresa.
        }
      }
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

  /** Entra con la cuenta de Google (sirve un @gmail.com o un correo de empresa que use Google). */
  async function entrarConGoogle() {
    setError('');
    setOcupado(true);
    try {
      const inicio = await api<{ state: string; modo: string; url: string }>('/api/auth/google/iniciar', {
        method: 'POST',
      });
      if (inicio.modo === 'mock') {
        const callback = await api<{ token: string }>('/api/auth/google/callback', {
          method: 'POST',
          body: { state: inicio.state },
        });
        navigate(`/acceso?token=${encodeURIComponent(callback.token)}`);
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

        {!enEmpresas && (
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
              {!esAdmin && (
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
                      <option value="">
                        {cargandoServidores ? 'Cargando servidores…' : '— Selecciona servidor —'}
                      </option>
                      {servidores.map((item) => (
                        <option key={item.descripcion} value={item.descripcion}>
                          {item.descripcion}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              )}
              <button type="submit" className="ing-boton" disabled={ocupado || (!esAdmin && cargandoServidores)}>
                {ocupado ? (
                  <span className="ing-giro" aria-label="Conectando" />
                ) : (
                  <>
                    <IconoAcceso nombre="enchufe" />
                    {esAdmin ? 'Ingresar' : 'Conectar'}
                  </>
                )}
              </button>
              {!esAdmin && !cargandoServidores && servidores.length === 0 && (
                <button type="button" className="ing-otro" onClick={() => void cargarServidores()}>
                  Volver a cargar los servidores
                </button>
              )}
            </form>

            {googleActivo && (
              <>
                <div className="ing-separador">o</div>
                <button type="button" className="ing-otro" disabled={ocupado} onClick={() => void entrarConGoogle()}>
                  <IconoAcceso nombre="google" className="ing-google" />
                  Continuar con Google
                </button>
              </>
            )}
          </>
        )}

        {enEmpresas && (
          <form onSubmit={(evento) => void ingresar(evento)}>
            <div className="ing-paso">
              <div className="ing-insignia">
                <IconoAcceso nombre="listo" />
                <span>
                  {usuario.trim()}
                  {!esAdmin && servidor ? ` @ ${servidor}` : ''}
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
