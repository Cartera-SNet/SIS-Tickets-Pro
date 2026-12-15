import { type FormEvent, type ReactNode, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ErrorHttp, api } from '../api/http';
import { IconoAcceso } from './IconoAcceso';

type Props = { alError: (mensaje: string) => void; pie?: ReactNode };

/** Ingreso de las personas de empresas externas: correo o usuario y clave. */
export function IngresoExterno({ alError, pie }: Props) {
  const navigate = useNavigate();
  const [identificador, setIdentificador] = useState('');
  const [clave, setClave] = useState('');
  const [verClave, setVerClave] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [ayuda, setAyuda] = useState(false);
  const [listo, setListo] = useState(false);

  async function entrar(evento: FormEvent) {
    evento.preventDefault();
    if (ocupado) return;
    if (!identificador.trim()) return alError('Escribe tu correo o usuario');
    if (!clave) return alError('Escribe tu clave');
    alError('');
    setOcupado(true);
    try {
      await api('/api/auth/externa/login', { method: 'POST', body: { identificador: identificador.trim(), clave } });
      navigate('/');
    } catch (fallo) {
      alError(fallo instanceof ErrorHttp ? fallo.message : 'No se pudo ingresar.');
    } finally {
      setOcupado(false);
    }
  }

  async function pedirAyuda(evento: FormEvent) {
    evento.preventDefault();
    if (ocupado) return;
    if (!identificador.trim()) return alError('Escribe tu correo o usuario');
    alError('');
    setOcupado(true);
    try {
      await api('/api/auth/externa/olvide', { method: 'POST', body: { identificador: identificador.trim() } });
      setListo(true);
    } catch (fallo) {
      alError(fallo instanceof ErrorHttp ? fallo.message : 'No se pudo enviar el aviso.');
    } finally {
      setOcupado(false);
    }
  }

  if (ayuda) {
    return (
      <form onSubmit={(evento) => void pedirAyuda(evento)} noValidate>
        {listo ? (
          <p className="ing-ayuda-texto">Listo. El administrador recibió tu aviso y te dará un enlace nuevo.</p>
        ) : (
          <>
            <p className="ing-ayuda-texto">Escribe tu correo o usuario y avisamos al administrador.</p>
            <div className="ing-grupo">
              <label className="ing-rotulo" htmlFor="ing-ext-ayuda">
                <IconoAcceso nombre="usuario" />
                Correo o usuario
              </label>
              <div className="ing-caja">
                <IconoAcceso nombre="usuario" className="ing-dentro" />
                <input
                  id="ing-ext-ayuda"
                  className="ing-campo"
                  type="text"
                  autoComplete="username"
                  autoFocus
                  value={identificador}
                  disabled={ocupado}
                  onChange={(evento) => {
                    setIdentificador(evento.target.value);
                    alError('');
                  }}
                />
              </div>
            </div>
            <button type="submit" className="ing-boton" disabled={ocupado}>
              {ocupado ? <span className="ing-giro" aria-label="Enviando" /> : 'Avisar al administrador'}
            </button>
          </>
        )}
        <button
          type="button"
          className="ing-otro"
          disabled={ocupado}
          onClick={() => {
            setAyuda(false);
            setListo(false);
            alError('');
          }}
        >
          Volver
        </button>
      </form>
    );
  }

  return (
    <form onSubmit={(evento) => void entrar(evento)} noValidate>
      <div className="ing-grupo">
        <label className="ing-rotulo" htmlFor="ing-ext-usuario">
          <IconoAcceso nombre="usuario" />
          Correo o usuario
        </label>
        <div className="ing-caja">
          <IconoAcceso nombre="usuario" className="ing-dentro" />
          <input
            id="ing-ext-usuario"
            className="ing-campo"
            type="text"
            placeholder="Digite su correo o usuario"
            autoComplete="username"
            autoFocus
            value={identificador}
            disabled={ocupado}
            onChange={(evento) => {
              setIdentificador(evento.target.value);
              alError('');
            }}
          />
        </div>
      </div>
      <div className="ing-grupo">
        <label className="ing-rotulo" htmlFor="ing-ext-clave">
          <IconoAcceso nombre="candado" />
          Contraseña
        </label>
        <div className="ing-caja">
          <IconoAcceso nombre="candado" className="ing-dentro" />
          <input
            id="ing-ext-clave"
            className="ing-campo"
            type={verClave ? 'text' : 'password'}
            placeholder="Digite su contraseña"
            autoComplete="current-password"
            value={clave}
            disabled={ocupado}
            onChange={(evento) => {
              setClave(evento.target.value);
              alError('');
            }}
          />
          <button
            type="button"
            className="ing-ver"
            aria-label={verClave ? 'Ocultar la contraseña' : 'Mostrar la contraseña'}
            onClick={() => setVerClave((ver) => !ver)}
          >
            <IconoAcceso nombre={verClave ? 'ojoTachado' : 'ojo'} />
          </button>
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
      <button type="button" className="ing-enlace ing-olvide" disabled={ocupado} onClick={() => setAyuda(true)}>
        ¿No puedes entrar?
      </button>
      {pie}
    </form>
  );
}
