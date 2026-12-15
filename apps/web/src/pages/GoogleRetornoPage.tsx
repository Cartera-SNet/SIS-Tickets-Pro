import { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ErrorHttp, api, prepararCsrf } from '../api/http';
import { IconoAcceso } from '../components/IconoAcceso';
import './ingreso.css';

export const CLAVE_ESTADO_GOOGLE = 'sis-google-state';

/** Página a la que Google devuelve a la persona: confirma la cuenta y sigue al ingreso. */
export function GoogleRetornoPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [error, setError] = useState('');
  const iniciado = useRef(false);

  useEffect(() => {
    // En desarrollo React ejecuta este efecto dos veces; el código de Google solo sirve una.
    if (iniciado.current) return;
    iniciado.current = true;
    const code = params.get('code') ?? '';
    const state = params.get('state') ?? '';
    const rechazo = params.get('error');
    let guardado: string | null = null;
    try {
      guardado = sessionStorage.getItem(CLAVE_ESTADO_GOOGLE);
      sessionStorage.removeItem(CLAVE_ESTADO_GOOGLE);
    } catch {
      guardado = null;
    }
    if (rechazo) {
      setError(
        rechazo === 'access_denied'
          ? 'Cancelaste el ingreso con Google. Puedes intentarlo de nuevo cuando quieras.'
          : 'Google no permitió el ingreso. Intenta de nuevo.',
      );
      return;
    }
    if (!code || !state || state !== guardado) {
      setError('Este enlace de Google ya no sirve. Vuelve a la pantalla de ingreso e inténtalo de nuevo.');
      return;
    }
    void (async () => {
      try {
        await prepararCsrf();
        const cuerpo = await api<{ listo?: boolean; token?: string; sedeId?: string }>('/api/auth/google/callback', {
          method: 'POST',
          body: { state, code },
        });
        if (cuerpo.listo) {
          navigate('/', { replace: true });
          return;
        }
        if (!cuerpo.token) {
          setError('No se pudo completar el ingreso con correo. Vuelve a intentarlo.');
          return;
        }
        navigate(`/acceso?token=${encodeURIComponent(cuerpo.token)}${cuerpo.sedeId ? `&sede=${cuerpo.sedeId}` : ''}`, { replace: true });
      } catch (fallo) {
        setError(fallo instanceof ErrorHttp || fallo instanceof Error ? fallo.message : 'No se pudo completar el ingreso con Google.');
      }
    })();
  }, [navigate, params]);

  return (
    <main className="ing-pagina">
      <div className="ing-tarjeta ing-retorno">
        <img className="ing-logo" src="/sis-logo.png" alt="SIS · Servicios Integrales en Sistemas" />
        {error ? (
          <>
            <div className="ing-error" role="alert">
              <IconoAcceso nombre="alerta" />
              <span>{error}</span>
            </div>
            <button type="button" className="ing-boton" onClick={() => navigate('/login', { replace: true })}>
              Volver al ingreso
            </button>
          </>
        ) : (
          <>
            <span className="ing-giro ing-giro-verde" aria-hidden="true" />
            <p>Confirmando tu cuenta de Google…</p>
          </>
        )}
      </div>
    </main>
  );
}
