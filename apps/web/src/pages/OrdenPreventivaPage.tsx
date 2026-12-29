import { CameraOutlined } from '@ant-design/icons';
import { BotonArchivo } from '../ui/BotonArchivo';
import { Button } from 'antd';
import { useEffect, useState } from 'react';
import { useAlerta } from '../ui/alerta';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ResponsableEquipo } from '../components/ResponsableEquipo';
import { ErrorHttp, api } from '../api/http';
import { CargandoOError } from '../ui/Cargando';

type Item = { id: string; texto: string; obligatorio: boolean; tipo: string; unidad?: string };
type Orden = {
  id: string;
  numero: string;
  estado: string;
  plan: { detalle: { items: Item[] } };
  equipo: {
    id: string;
    sedeId: string;
    placa: string | null;
    tipo: string;
    responsable?: { id: string; nombre: string } | null;
  };
  actas?: { id: string; numero: string; estado: string }[];
};

export function OrdenPreventivaPage() {
  const { id = '' } = useParams();
  const [orden, setOrden] = useState<Orden | null>(null);
  const [valores, setValores] = useState<Record<string, string>>({});
  const [fotos, setFotos] = useState<Record<string, boolean>>({});
  const [errorCarga, setErrorCarga] = useState('');
  const alertar = useAlerta();
  const navigate = useNavigate();

  async function cambiarResponsable(responsableId?: string) {
    if (!orden) return;
    try {
      const cuerpo = await api<{ responsable: Orden['equipo']['responsable'] }>(
        `/api/inventario/equipos/${orden.equipo.id}/responsable`,
        { method: 'PATCH', body: { responsableId: responsableId ?? null } },
      );
      setOrden({ ...orden, equipo: { ...orden.equipo, responsable: cuerpo.responsable } });
    } catch (error) {
      alertar(error instanceof ErrorHttp ? error.message : 'No se pudo guardar el responsable.');
    }
  }

  useEffect(() => {
    api<Orden>(`/api/preventivo/ordenes/${id}`)
      .then(setOrden)
      .catch((error: unknown) => {
        const mensaje = error instanceof ErrorHttp ? error.message : 'No se encontró la orden.';
        setErrorCarga(mensaje);
        alertar(mensaje, 'error');
      });
  }, [id, alertar]);

  async function ejecutar() {
    if (!orden) {
      return;
    }
    const resultados = orden.plan.detalle.items.map((item) => ({
      itemId: item.id,
      valor: valores[item.id],
      foto: item.tipo === 'foto' ? Boolean(fotos[item.id]) : undefined,
    }));
    try {
      const cuerpo = await api<{ actaId?: string }>(`/api/preventivo/ordenes/${id}/ejecutar`, {
        method: 'POST',
        body: { resultados },
      });
      alertar('Checklist completo. El acta quedó pendiente de firma.', 'success');
      if (cuerpo.actaId) navigate(`/actas/${cuerpo.actaId}`);
    } catch (error) {
      alertar(error instanceof ErrorHttp ? error.message : 'No se pudo cerrar la checklist.');
    }
  }

  if (!orden) {
    return <CargandoOError error={errorCarga} texto="Cargando la orden…" />;
  }

  const acta = orden.actas?.[0];
  const ejecutada = orden.estado === 'CERRADA_CON_ACTA' || Boolean(acta && acta.estado !== 'FIRMA_RECHAZADA');

  return (
    <section>
      <h1>{orden.numero}</h1>
      <p>
        {orden.equipo.tipo} · {orden.equipo.placa} · {orden.estado}
      </p>
      {ejecutada ? (
        <p>
          Esta orden ya se ejecutó.{' '}
          {acta && <Link to={`/actas/${acta.id}`}>Ver acta {acta.numero}</Link>}
        </p>
      ) : (
        <>
          <label style={{ display: 'grid', gap: 6, maxWidth: 420, marginBottom: 16 }}>
            Responsable que firma el acta
            <ResponsableEquipo
              sedeId={orden.equipo.sedeId}
              value={orden.equipo.responsable?.id}
              onChange={(valor) => void cambiarResponsable(valor)}
            />
          </label>
          <p>Completa los ítems obligatorios. En el celular la lista va en una sola columna.</p>
          <ul style={{ listStyle: 'none', padding: 0 }}>
            {orden.plan.detalle.items.map((item) => (
              <li key={item.id} style={{ marginBottom: 16 }}>
                <label>
                  {item.texto}
                  {item.obligatorio ? ' (obligatorio)' : ''}
                  {item.unidad ? ` · ${item.unidad}` : ''}
                </label>
                {item.tipo === 'foto' ? (
                  <BotonArchivo
                    texto={fotos[item.id] ? 'Cambiar foto' : 'Tomar o elegir foto'}
                    accept="image/*"
                    icono={<CameraOutlined />}
                    tamano="small"
                    onArchivo={() => setFotos((actual) => ({ ...actual, [item.id]: true }))}
                  />
                ) : (
                  <input
                    style={{ display: 'block', width: '100%', marginTop: 4 }}
                    value={valores[item.id] ?? ''}
                    onChange={(evento) => setValores((actual) => ({ ...actual, [item.id]: evento.target.value }))}
                    placeholder={item.tipo === 'casilla' ? 'si' : 'valor'}
                  />
                )}
              </li>
            ))}
          </ul>
          <Button type="primary" onClick={ejecutar} block disabled={!orden.equipo.responsable}>
            {acta ? 'Crear versión nueva del acta' : 'Generar acta'}
          </Button>
        </>
      )}
    </section>
  );
}
