import { useEffect, useState } from 'react';
import { ErrorHttp, api } from '../../api/http';
import { useTiempoReal } from '../../api/tiempo-real';
import { useAlerta } from '../../ui/alerta';

/** Trae un panel de la API y lo refresca solo cuando llega un ticket, un mensaje o un aviso. */
export function usePanel<T>(url: string, mensajeError: string): T | null {
  const { on } = useTiempoReal();
  const alertar = useAlerta();
  const [datos, setDatos] = useState<T | null>(null);

  useEffect(() => {
    let activo = true;
    function cargar() {
      api<T>(url)
        .then((respuesta) => {
          if (activo) setDatos(respuesta);
        })
        .catch((error: unknown) => {
          if (!activo) return;
          setDatos(null);
          alertar(error instanceof ErrorHttp && error.status === 403 ? '' : mensajeError);
        });
    }
    cargar();
    const bajas = (['connect', 'notificacion', 'ticket:mensaje', 'ticket:creado'] as const).map((evento) =>
      on(evento, (() => cargar()) as (...args: never[]) => void),
    );
    return () => {
      activo = false;
      bajas.forEach((baja) => baja());
    };
  }, [url, on, alertar, mensajeError]);

  return datos;
}
