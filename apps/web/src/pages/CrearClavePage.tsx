import { type FormEvent, useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ErrorHttp, api, prepararCsrf } from '../api/http';
import { IconoAcceso } from '../components/IconoAcceso';
import './ingreso.css';

/** Pantalla del enlace de invitación: la persona crea su propia clave. */
export function CrearClavePage() {
  const [parametros] = useSearchParams();
  const token = parametros.get('token') ?? '';
  const navigate = useNavigate();
  const [dueno, setDueno] = useState<{ nombre: string; empresa: string } | null>(null);
  const [vencido, setVencido] = useState(false);
  const [clave, setClave] = useState('');
  const [repetida, setRepetida] = useState('');
  const [ver, setVer] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!token) {
      setVencido(true);
      return;
    }
    prepararCsrf()
      .then(() =>
        api<{ nombre: string; empresa: string }>(`/api/auth/externa/invitacion?token=${encodeURIComponent(token)}`),
      )
      .then(setDueno)
      .catch(() => setVencido(true));
  }, [token]);

  async function guardar(evento: FormEvent) {
    evento.preventDefault();
    if (ocupado) return;
    if (clave.length < 8) return setError('Escribe una clave de al menos 8 caracteres, con letras y números.');
    if (clave !== repetida) return setError('Las dos claves no son iguales.');
    setError('');
    setOcupado(true);
    try {
      await api('/api/auth/externa/crear-clave', { method: 'POST', body: { token, clave } });
      navigate('/');
    } catch (fallo) {
      setError(fallo instanceof ErrorHttp ? fallo.message : 'No se pudo guardar la clave.');
    } finally {
      setOcupado(false);
    }
  }

  return (
    <main className="ing-pagina">
      <div className="ing-tarjeta">
        <div className="ing-cab">
          <img className="ing-logo" src="/sis-logo.png" alt="SIS · Servicios Integrales en Sistemas" />
          <h1>
            Mesa de <span>Ayuda TI</span>
          </h1>
          <p>{dueno ? `Hola ${dueno.nombre}, crea tu clave` : 'Crear clave'}</p>
        </div>

        {error && (
          <div className="ing-error" role="alert">
            <IconoAcceso nombre="alerta" />
            <span>{error}</span>
          </div>
        )}

        {vencido && (
          <>
            <div className="ing-error" role="alert">
              <IconoAcceso nombre="alerta" />
              <span>Este enlace ya no sirve. Pide uno nuevo a tu administrador.</span>
            </div>
            <Link className="ing-otro ing-nota-enlace" to="/login">
              Ir a ingresar
            </Link>
          </>
        )}

        {dueno && !vencido && (
          <form onSubmit={(evento) => void guardar(evento)} noValidate>
            <p className="ing-nota">{dueno.empresa}</p>
            <div className="ing-grupo">
              <label className="ing-rotulo" htmlFor="clave-nueva">
                <IconoAcceso nombre="candado" />
                Clave nueva
              </label>
              <div className="ing-caja">
                <IconoAcceso nombre="candado" className="ing-dentro" />
                <input
                  id="clave-nueva"
                  className="ing-campo"
                  type={ver ? 'text' : 'password'}
                  autoComplete="new-password"
                  autoFocus
                  value={clave}
                  disabled={ocupado}
                  onChange={(evento) => {
                    setClave(evento.target.value);
                    setError('');
                  }}
                />
                <button
                  type="button"
                  className="ing-ver"
                  aria-label={ver ? 'Ocultar la clave' : 'Mostrar la clave'}
                  onClick={() => setVer((valor) => !valor)}
                >
                  <IconoAcceso nombre={ver ? 'ojoTachado' : 'ojo'} />
                </button>
              </div>
            </div>
            <div className="ing-grupo">
              <label className="ing-rotulo" htmlFor="clave-repetida">
                <IconoAcceso nombre="candado" />
                Repite la clave
              </label>
              <div className="ing-caja">
                <IconoAcceso nombre="candado" className="ing-dentro" />
                <input
                  id="clave-repetida"
                  className="ing-campo"
                  type={ver ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={repetida}
                  disabled={ocupado}
                  onChange={(evento) => {
                    setRepetida(evento.target.value);
                    setError('');
                  }}
                />
              </div>
            </div>
            <button type="submit" className="ing-boton" disabled={ocupado}>
              {ocupado ? (
                <span className="ing-giro" aria-label="Guardando" />
              ) : (
                <>
                  <IconoAcceso nombre="ingresar" />
                  Guardar y entrar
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
