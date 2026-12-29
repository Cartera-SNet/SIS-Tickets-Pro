import { Navigate, Outlet } from 'react-router-dom';
import { useEffect, useState } from 'react';
import { ErrorHttp, type Sesion, api } from '../api/http';
import { TiempoRealProvider } from '../api/tiempo-real';
import { PendientePage } from '../pages/PendientePage';
import { ModalNombre } from '../components/ModalNombre';
import { ModalClaveNueva } from '../components/ModalClaveNueva';

export function RequireSession() {
  const [estado, setEstado] = useState<'carga' | 'ok' | 'no' | 'pendiente' | 'base'>('carga');
  const [sesion, setSesion] = useState<Sesion | null>(null);

  useEffect(() => {
    api<Sesion>('/api/auth/me')
      .then((actual) => {
        setSesion(actual);
        if (!actual.puedeEntrar) {
          setEstado('pendiente');
        } else {
          setEstado('ok');
        }
      })
      .catch((error: unknown) => {
        setEstado(error instanceof ErrorHttp && error.status === 503 ? 'base' : 'no');
      });
  }, []);

  if (estado === 'carga') {
    return <p className="login-panel">Comprobando la sesión…</p>;
  }
  if (estado === 'base') {
    return (
      <div className="login-panel">
        <div className="info-discreta">La base de datos no está disponible.</div>
      </div>
    );
  }
  if (estado === 'no') {
    return <Navigate to="/login" replace />;
  }
  const modalNombre =
    sesion?.faltaNombre === true ? (
      <ModalNombre
        nombresIniciales={sesion.nombres}
        apellidosIniciales={sesion.apellidos}
        alGuardar={(datos) => setSesion({ ...sesion, ...datos, faltaNombre: false })}
      />
    ) : null;
  if (sesion?.debeCambiarClave === true) {
    return <ModalClaveNueva alGuardar={() => setSesion({ ...sesion, debeCambiarClave: false })} />;
  }
  if (estado === 'pendiente') {
    return (
      <>
        <PendientePage rechazada={sesion?.estadoAprobacion === 'RECHAZADO'} />
        {modalNombre}
      </>
    );
  }
  return (
    <TiempoRealProvider>
      <Outlet context={sesion} />
      {modalNombre}
    </TiempoRealProvider>
  );
}
