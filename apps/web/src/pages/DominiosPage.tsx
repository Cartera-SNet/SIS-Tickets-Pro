import { Button, Input, Modal, Select } from 'antd';
import { useCallback, useEffect, useState } from 'react';
import { ConfigSubnav } from '../components/ConfigSubnav';
import { ErrorHttp, api } from '../api/http';
import { useAlerta } from '../ui/alerta';
import { useAvisarEnVista } from '../ui/avisar';
import { PantallaVacia } from '../components/PantallaVacia';

type Dominio = {
  id: string;
  dominio: string;
  activo: boolean;
  sedeId: string | null;
  empresa: string | null;
  externa: boolean;
};
type Sede = { id: string; nombre: string };
type Formulario = { id: string; dominio: string; sedeId: string };

const VACIO: Formulario = { id: '', dominio: '', sedeId: '' };

/** Dominios de correo que pueden ingresar o registrarse con Google. */
export function DominiosPage() {
  const alertar = useAlerta();
  const avisar = useAvisarEnVista();
  const [dominios, setDominios] = useState<Dominio[]>([]);
  const [externas, setExternas] = useState<Sede[]>([]);
  const [formulario, setFormulario] = useState<Formulario | null>(null);
  const [pregunta, setPregunta] = useState<{
    titulo: string;
    texto: string;
    boton: string;
    accion: () => Promise<void>;
  } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState('');

  const cargar = useCallback(() => {
    api<Dominio[]>('/api/dominios')
      .then(setDominios)
      .catch((fallo: unknown) => alertar(fallo instanceof ErrorHttp ? fallo.message : 'No se cargaron los dominios.'));
  }, [alertar]);

  useEffect(cargar, [cargar]);

  useEffect(() => {
    api<(Sede & { activo: boolean })[]>('/api/externas/empresas')
      .then((filas) => setExternas(filas.filter((fila) => fila.activo)))
      .catch(() => setExternas([]));
  }, []);

  async function guardar() {
    if (!formulario) return;
    if (!formulario.id && !formulario.dominio.trim()) return setError('Escribe el dominio.');
    if (!formulario.sedeId) return setError('Elige la empresa.');
    setError('');
    setOcupado(true);
    try {
      if (formulario.id) {
        await api(`/api/dominios/${formulario.id}`, { method: 'PATCH', body: { sedeId: formulario.sedeId } });
      } else {
        await api('/api/dominios', {
          method: 'POST',
          body: { dominio: formulario.dominio.trim(), sedeId: formulario.sedeId },
        });
      }
      setFormulario(null);
      avisar('Guardado.');
      cargar();
    } catch (fallo) {
      setError(fallo instanceof ErrorHttp ? fallo.message : 'No se pudo guardar.');
    } finally {
      setOcupado(false);
    }
  }

  function preguntarEstado(fila: Dominio) {
    const activar = !fila.activo;
    setPregunta({
      titulo: activar ? 'Activar dominio' : 'Desactivar dominio',
      texto: activar
        ? `Las personas de @${fila.dominio} podrán entrar con Google.`
        : `Las personas de @${fila.dominio} ya no podrán entrar con Google.`,
      boton: activar ? 'Activar' : 'Desactivar',
      accion: async () => {
        await api(`/api/dominios/${fila.id}`, { method: 'PATCH', body: { activo: activar } });
        cargar();
      },
    });
  }

  function preguntarQuitar(fila: Dominio) {
    setPregunta({
      titulo: 'Quitar dominio',
      texto: `Las personas de @${fila.dominio} ya no podrán entrar con Google.`,
      boton: 'Quitar',
      accion: async () => {
        await api(`/api/dominios/${fila.id}`, { method: 'DELETE' });
        cargar();
      },
    });
  }

  async function confirmar() {
    if (!pregunta) return;
    setOcupado(true);
    try {
      await pregunta.accion();
      setPregunta(null);
    } catch (fallo) {
      setPregunta(null);
      alertar(fallo instanceof ErrorHttp ? fallo.message : 'No se pudo completar.');
    } finally {
      setOcupado(false);
    }
  }

  const opciones = externas.map((sede) => ({ value: sede.id, label: sede.nombre }));

  return (
    <section className="config-page">
      <ConfigSubnav actual="Dominios permitidos" />
      <div className="pagina-cabecera">
        <div>
          <h1>Dominios permitidos</h1>
          <p>Solo las empresas externas ingresan con Google, y solo con los correos de estos dominios.</p>
        </div>
        <Button
          type="primary"
          onClick={() => {
            setError('');
            setFormulario({ ...VACIO });
          }}
        >
          Nuevo dominio
        </Button>
      </div>

      <article className="tabla-caja">
        {dominios.length === 0 ? (
          <PantallaVacia
            titulo="Sin dominios"
            texto="Nadie puede entrar con Google. Agrega el primero con «Nuevo dominio»."
            accion={{
              texto: 'Nuevo dominio',
              alPulsar: () => {
                setError('');
                setFormulario({ ...VACIO });
              },
            }}
          />
        ) : (
          <div className="tabla-scroll">
            <table className="tabla-sis tabla-externas tabla-externas-tarjetas">
              <thead>
                <tr>
                  <th>Dominio</th>
                  <th>Empresa</th>
                  <th>Estado</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {dominios.map((fila) => (
                  <tr key={fila.id}>
                    <td>
                      <strong>@{fila.dominio}</strong>
                    </td>
                    <td>{fila.empresa || '—'}</td>
                    <td>
                      <span className={fila.activo ? 'chip chip-ok' : 'chip chip-peligro'}>
                        {fila.activo ? 'Activo' : 'Inactivo'}
                      </span>
                    </td>
                    <td className="acciones-externas">
                      <div className="acciones-caja">
                        <Button
                          size="small"
                          onClick={() => {
                            setError('');
                            setFormulario({ id: fila.id, dominio: fila.dominio, sedeId: fila.sedeId ?? '' });
                          }}
                        >
                          Editar
                        </Button>
                        <Button size="small" onClick={() => preguntarEstado(fila)}>
                          {fila.activo ? 'Desactivar' : 'Activar'}
                        </Button>
                        <Button size="small" danger onClick={() => preguntarQuitar(fila)}>
                          Quitar
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </article>

      <Modal
        open={formulario !== null}
        centered
        title={formulario?.id ? 'Editar dominio' : 'Nuevo dominio'}
        okText="Guardar"
        cancelText="Cancelar"
        confirmLoading={ocupado}
        onOk={() => void guardar()}
        onCancel={() => setFormulario(null)}
        destroyOnHidden
      >
        {formulario && (
          <div className="modal-form">
            <label>
              <span>Dominio</span>
              <Input
                autoFocus={!formulario.id}
                maxLength={120}
                disabled={Boolean(formulario.id)}
                addonBefore="@"
                value={formulario.dominio}
                onChange={(evento) => setFormulario({ ...formulario, dominio: evento.target.value })}
              />
            </label>
            <label>
              <span>Empresa</span>
              <Select
                value={formulario.sedeId || undefined}
                placeholder="Elige la empresa"
                options={opciones}
                onChange={(valor) => setFormulario({ ...formulario, sedeId: valor })}
              />
            </label>
            {error && <p className="modal-nombre-error">{error}</p>}
          </div>
        )}
      </Modal>

      <Modal
        open={pregunta !== null}
        centered
        title={pregunta?.titulo}
        okText={pregunta?.boton}
        cancelText="Cancelar"
        confirmLoading={ocupado}
        onOk={() => void confirmar()}
        onCancel={() => setPregunta(null)}
        destroyOnHidden
      >
        <p>{pregunta?.texto}</p>
      </Modal>
    </section>
  );
}
