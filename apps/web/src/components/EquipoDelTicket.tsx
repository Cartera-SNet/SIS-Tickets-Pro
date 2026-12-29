import { Select } from 'antd';
import { useEffect, useState } from 'react';
import { ErrorHttp, api } from '../api/http';
import { useAlerta } from '../ui/alerta';

type Equipo = { id: string; tipo?: string; placa?: string | null; serial?: string | null };

const etiqueta = (equipo: Equipo) =>
  [equipo.tipo, equipo.placa, equipo.serial && equipo.serial !== equipo.placa ? equipo.serial : null]
    .filter(Boolean)
    .join(' · ') || 'Equipo';

/** Enlaza el ticket con un equipo del inventario de su sede. */
export function EquipoDelTicket({
  ticketId,
  actual,
  alCambiar,
}: {
  ticketId: string;
  actual?: Equipo | null;
  alCambiar: () => void;
}) {
  const alertar = useAlerta();
  const [abierto, setAbierto] = useState(false);
  const [busqueda, setBusqueda] = useState('');
  const [equipos, setEquipos] = useState<Equipo[]>([]);
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    if (!abierto) return;
    let vivo = true;
    const espera = window.setTimeout(() => {
      const q = busqueda.trim() ? `?q=${encodeURIComponent(busqueda.trim())}` : '';
      api<Equipo[]>(`/api/tickets/${ticketId}/equipos${q}`)
        .then((lista) => {
          if (vivo) setEquipos(Array.isArray(lista) ? lista : []);
        })
        .catch(() => undefined);
    }, 250);
    return () => {
      vivo = false;
      window.clearTimeout(espera);
    };
  }, [abierto, busqueda, ticketId]);

  async function cambiar(equipoId?: string) {
    setGuardando(true);
    try {
      await api(`/api/tickets/${ticketId}/equipo`, { method: 'POST', body: { equipoId: equipoId ?? null } });
      setBusqueda('');
      alCambiar();
    } catch (error) {
      alertar(error instanceof ErrorHttp ? error.message : 'No se pudo enlazar el equipo.');
    } finally {
      setGuardando(false);
    }
  }

  const lista = actual && !equipos.some((equipo) => equipo.id === actual.id) ? [actual, ...equipos] : equipos;
  return (
    <Select
      showSearch
      allowClear
      aria-label="Equipo del inventario"
      style={{ width: '100%' }}
      placeholder="Enlazar con el inventario"
      filterOption={false}
      loading={guardando}
      value={actual?.id}
      onFocus={() => setAbierto(true)}
      onBlur={() => setAbierto(false)}
      onSearch={setBusqueda}
      onChange={(valor?: string) => void cambiar(valor)}
      notFoundContent="No hay equipos en el inventario de esta sede"
      options={lista.map((equipo) => ({ value: equipo.id, label: etiqueta(equipo) }))}
    />
  );
}
