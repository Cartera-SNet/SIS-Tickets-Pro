import { Button, Input, Modal, Radio, Select } from 'antd';
import { useCallback, useEffect, useState } from 'react';
import { ErrorHttp, api } from '../api/http';
import { CamposRolPersona, NIVELES_OPCIONES, type RolPersona } from '../components/CamposRolPersona';
import {
  ChipAprobacion,
  FranjaPendientes,
  useAprobacionIngreso,
  type EstadoAprobacion,
  type PersonaPorAprobar,
} from '../components/AprobacionIngreso';
import { PantallaVacia } from '../components/PantallaVacia';
import { useAlerta } from '../ui/alerta';
import { useAvisarEnVista } from '../ui/avisar';
import { useOrdenTabla } from '../ui/orden';

type Persona = {
  id: string;
  nombre: string;
  correoNotificaciones: string | null;
  usuarioLocal: string | null;
  activo: boolean;
  estadoAprobacion?: EstadoAprobacion;
  rol: RolPersona;
  niveles: string[];
  estadoAcceso: 'ACTIVA' | 'CLAVE_TEMPORAL' | 'INVITADA' | 'SIN_ACCESO';
};
type Resumen = { empresa: { id: string; nombre: string }; personas: Persona[] };
type Modo = 'ENLACE' | 'CLAVE';
type Entrega = { nombre: string; modo: Modo; enlace?: string; claveTemporal?: string };

const ESTADO_ACCESO: Record<Persona['estadoAcceso'], { texto: string; clase: string }> = {
  ACTIVA: { texto: 'Con clave', clase: 'chip chip-ok' },
  CLAVE_TEMPORAL: { texto: 'Clave temporal', clase: 'chip chip-info' },
  INVITADA: { texto: 'Falta crear clave', clase: 'chip chip-info' },
  SIN_ACCESO: { texto: 'Sin acceso', clase: 'chip chip-peligro' },
};

const ROLES_EMPRESA: readonly RolPersona[] = ['SOLICITANTE', 'TECNICO'];
const OPCIONES_ROL = [
  { value: 'SOLICITANTE', label: 'Solicitante' },
  { value: 'TECNICO', label: 'Técnico' },
];

const NUEVA = {
  nombres: '',
  apellidos: '',
  correo: '',
  usuario: '',
  rol: 'SOLICITANTE' as RolPersona,
  niveles: [] as string[],
  modo: 'ENLACE' as Modo,
};

/** El administrador de una empresa externa maneja aquí a las personas de su empresa. */
export function MiEmpresaPage() {
  const alertar = useAlerta();
  const avisar = useAvisarEnVista();
  const [datos, setDatos] = useState<Resumen | null>(null);
  const [form, setForm] = useState<typeof NUEVA | null>(null);
  const [entrega, setEntrega] = useState<Entrega | null>(null);
  const [pregunta, setPregunta] = useState<{
    titulo: string;
    texto: string;
    boton: string;
    accion: () => Promise<void>;
  } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState('');
  // Tras un intento de guardar, los campos que faltan se marcan en rojo.
  const [intento, setIntento] = useState(false);

  const cargar = useCallback(() => {
    api<Resumen>('/api/mi-empresa')
      .then(setDatos)
      .catch((fallo: unknown) => alertar(fallo instanceof ErrorHttp ? fallo.message : 'No se cargó tu empresa.'));
  }, [alertar]);

  useEffect(cargar, [cargar]);

  const personas = datos?.personas ?? [];
  const aprobacion = useAprobacionIngreso((id) => `/api/mi-empresa/personas/${id}/aprobacion`, cargar);
  const porAprobar = (persona: Persona): PersonaPorAprobar => ({
    id: persona.id,
    nombre: persona.nombre,
    correo: persona.correoNotificaciones,
    empresa: datos?.empresa.nombre,
  });
  const pendientes = personas
    .filter((persona) => persona.activo && persona.rol !== 'ADMINISTRADOR' && persona.estadoAprobacion === 'PENDIENTE')
    .map(porAprobar);
  const { ordenadas, titulo } = useOrdenTabla(personas, {
    nombre: (fila) => fila.nombre,
    rol: (fila) => fila.rol,
    acceso: (fila) => fila.estadoAcceso,
    estado: (fila) => (fila.activo ? 0 : 1),
  });

  async function cambiar(persona: Persona, cambios: { rol?: RolPersona; niveles?: string[] }) {
    try {
      await api(`/api/mi-empresa/personas/${persona.id}`, { method: 'PATCH', body: cambios });
      avisar(cambios.rol ? 'Rol cambiado.' : 'Niveles guardados.');
    } catch (fallo) {
      alertar(fallo instanceof ErrorHttp ? fallo.message : 'No se pudo guardar.');
    }
    cargar();
  }

  async function guardar() {
    if (!form) return;
    setIntento(true);
    if (!form.nombres.trim() || !form.apellidos.trim()) return setError('Escribe nombres y apellidos.');
    if (!form.correo.trim() && !form.usuario.trim()) return setError('Escribe el correo o el usuario (al menos uno de los dos).');
    if (form.rol === 'TECNICO' && form.niveles.length === 0) return setError('Elige al menos un nivel.');
    setError('');
    setOcupado(true);
    try {
      const creada = await api<{ enlace?: string; claveTemporal?: string; modo: Modo }>('/api/mi-empresa/personas', {
        method: 'POST',
        body: {
          ...form,
          correo: form.correo.trim() || undefined,
          usuario: form.usuario.trim() || undefined,
          niveles: form.rol === 'TECNICO' ? form.niveles : undefined,
        },
      });
      setEntrega({ nombre: `${form.nombres.trim()} ${form.apellidos.trim()}`, ...creada });
      setForm(null);
      cargar();
    } catch (fallo) {
      setError(fallo instanceof ErrorHttp ? fallo.message : 'No se pudo crear la persona.');
    } finally {
      setOcupado(false);
    }
  }

  function preguntarAcceso(persona: Persona, modo: Modo) {
    setPregunta({
      titulo: modo === 'ENLACE' ? 'Enlace nuevo' : 'Clave temporal nueva',
      texto: `La clave actual de ${persona.nombre} dejará de servir.`,
      boton: 'Continuar',
      accion: async () => {
        const creada = await api<{ enlace?: string; claveTemporal?: string; modo: Modo }>(
          `/api/mi-empresa/personas/${persona.id}/acceso`,
          { method: 'POST', body: { modo } },
        );
        setEntrega({ nombre: persona.nombre, ...creada });
        cargar();
      },
    });
  }

  function preguntarEstado(persona: Persona) {
    const activar = !persona.activo;
    setPregunta({
      titulo: activar ? 'Activar persona' : 'Desactivar persona',
      texto: activar ? `${persona.nombre} podrá entrar de nuevo.` : `${persona.nombre} ya no podrá entrar.`,
      boton: activar ? 'Activar' : 'Desactivar',
      accion: async () => {
        await api(`/api/mi-empresa/personas/${persona.id}`, { method: 'PATCH', body: { activo: activar } });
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

  async function copiar(texto: string) {
    try {
      await navigator.clipboard.writeText(texto);
      avisar('Copiado.');
    } catch {
      avisar('No se pudo copiar. Selecciónalo y cópialo a mano.');
    }
  }

  function abrirNueva() {
    setError('');
    setIntento(false);
    setForm({ ...NUEVA });
  }

  return (
    <section className="config-page">
      <div className="pagina-cabecera">
        <div>
          <h1>Mi empresa</h1>
          <p>{datos ? datos.empresa.nombre : 'Las personas de tu empresa.'}</p>
        </div>
        <Button type="primary" onClick={abrirNueva} disabled={!datos}>
          Nueva persona
        </Button>
      </div>

      <FranjaPendientes pendientes={pendientes} alRevisar={aprobacion.revisar} />
      <article className="tabla-caja">
        {datos && personas.length === 0 ? (
          <PantallaVacia
            titulo="Sin personas"
            texto="Agrega la primera con «Nueva persona»."
            accion={{ texto: 'Nueva persona', alPulsar: abrirNueva }}
          />
        ) : (
          <div className="tabla-scroll">
            <table className="tabla-sis tabla-externas tabla-personas tabla-mi-empresa">
              <thead>
                <tr>
                  {titulo('nombre', 'Nombre')}
                  {titulo('rol', 'Rol')}
                  <th>Niveles</th>
                  {titulo('acceso', 'Acceso')}
                  {titulo('estado', 'Estado')}
                  <th />
                </tr>
              </thead>
              <tbody>
                {ordenadas.map((persona) => {
                  const esAdmin = persona.rol === 'ADMINISTRADOR';
                  return (
                    <tr key={persona.id}>
                      <td>
                        <strong>{persona.nombre}</strong>
                        <small
                          className="celda-sub celda-sub-una"
                          title={[persona.correoNotificaciones, persona.usuarioLocal].filter(Boolean).join(' · ')}
                        >
                          {persona.correoNotificaciones ?? persona.usuarioLocal ?? '—'}
                        </small>
                      </td>
                      <td data-etiqueta="Rol">
                        {esAdmin ? (
                          <span className="chip-suave">Administrador</span>
                        ) : (
                          <Select
                            aria-label={`Rol de ${persona.nombre}`}
                            size="small"
                            className="usuarios-select-rol"
                            disabled={!persona.activo}
                            value={persona.rol}
                            options={OPCIONES_ROL}
                            onChange={(valor: RolPersona) => void cambiar(persona, { rol: valor })}
                          />
                        )}
                      </td>
                      <td data-etiqueta="Niveles" className={persona.rol === 'TECNICO' ? undefined : 'celda-vacia'}>
                        {persona.rol === 'TECNICO' ? (
                          <Select
                            mode="multiple"
                            aria-label={`Niveles de ${persona.nombre}`}
                            size="small"
                            className="usuarios-select-niveles"
                            disabled={!persona.activo}
                            status={persona.niveles.length === 0 ? 'warning' : undefined}
                            placeholder="Elegir niveles"
                            optionLabelProp="value"
                            maxTagCount={3}
                            value={persona.niveles}
                            options={NIVELES_OPCIONES}
                            onChange={(valores: string[]) => void cambiar(persona, { niveles: valores })}
                          />
                        ) : (
                          <span className="chip-suave">—</span>
                        )}
                      </td>
                      <td data-etiqueta="Acceso">
                        <span className={ESTADO_ACCESO[persona.estadoAcceso].clase}>
                          {ESTADO_ACCESO[persona.estadoAcceso].texto}
                        </span>
                      </td>
                      <td data-etiqueta="Estado">
                        {!esAdmin && persona.activo && persona.estadoAprobacion && persona.estadoAprobacion !== 'APROBADO' ? (
                          <ChipAprobacion
                            estado={persona.estadoAprobacion}
                            alRevisar={() => aprobacion.revisar(porAprobar(persona))}
                          />
                        ) : (
                          <span className={persona.activo ? 'chip chip-ok' : 'chip chip-peligro'}>
                            {persona.activo ? 'Activa' : 'Inactiva'}
                          </span>
                        )}
                      </td>
                      <td className="acciones-externas">
                        {!esAdmin && (
                          <div className="acciones-caja acciones-largas">
                            <Button size="small" onClick={() => preguntarAcceso(persona, 'ENLACE')}>
                              Enlace nuevo
                            </Button>
                            <Button size="small" onClick={() => preguntarAcceso(persona, 'CLAVE')}>
                              Clave temporal
                            </Button>
                            <Button size="small" onClick={() => preguntarEstado(persona)}>
                              {persona.activo ? 'Desactivar' : 'Activar'}
                            </Button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </article>

      {aprobacion.modal}

      <Modal
        open={form !== null}
        centered
        title="Nueva persona"
        okText="Crear"
        cancelText="Cancelar"
        confirmLoading={ocupado}
        onOk={() => void guardar()}
        onCancel={() => setForm(null)}
        destroyOnHidden
      >
        {form && (
          <div className="modal-form">
            <label>
              <span>Nombres <b className="obligatorio">*</b></span>
              <Input
                autoFocus
                status={intento && !form.nombres.trim() ? 'error' : undefined}
                placeholder="Digita los nombres"
                maxLength={80}
                value={form.nombres}
                onChange={(evento) => setForm({ ...form, nombres: evento.target.value })}
              />
            </label>
            <label>
              <span>Apellidos <b className="obligatorio">*</b></span>
              <Input
                status={intento && !form.apellidos.trim() ? 'error' : undefined}
                placeholder="Digita los apellidos"
                maxLength={80}
                value={form.apellidos}
                onChange={(evento) => setForm({ ...form, apellidos: evento.target.value })}
              />
            </label>
            <label>
              <span>Correo <b className="obligatorio">*</b></span>
              <Input
                type="email"
                status={intento && !form.correo.trim() && !form.usuario.trim() ? 'error' : undefined}
                placeholder="Digita el correo"
                maxLength={120}
                value={form.correo}
                onChange={(evento) => setForm({ ...form, correo: evento.target.value })}
              />
            </label>
            <label>
              <span>Usuario <b className="obligatorio">*</b></span>
              <Input
                status={intento && !form.correo.trim() && !form.usuario.trim() ? 'error' : undefined}
                placeholder="Digita el usuario"
                maxLength={40}
                value={form.usuario}
                onChange={(evento) => setForm({ ...form, usuario: evento.target.value })}
              />
            </label>
            <p className="form-ayuda"><b className="obligatorio">*</b> Obligatorios. Del correo y el usuario, escribe al menos uno (o ambos).</p>
            <CamposRolPersona
              roles={ROLES_EMPRESA}
              rol={form.rol}
              niveles={form.niveles}
              alCambiar={(cambio) => setForm({ ...form, ...cambio })}
            />
            <div className="modal-form-grupo">
              <span>Cómo le das el acceso</span>
              <Radio.Group
                value={form.modo}
                onChange={(evento) => setForm({ ...form, modo: evento.target.value as Modo })}
              >
                <Radio value="ENLACE">Enlace: la persona crea su clave</Radio>
                <Radio value="CLAVE">Clave temporal: se la das tú</Radio>
              </Radio.Group>
            </div>
            {error && <p className="modal-nombre-error">{error}</p>}
          </div>
        )}
      </Modal>

      <Modal
        open={entrega !== null}
        centered
        title={entrega?.modo === 'ENLACE' ? 'Enlace listo' : 'Clave temporal'}
        footer={
          <Button type="primary" onClick={() => setEntrega(null)}>
            Listo
          </Button>
        }
        onCancel={() => setEntrega(null)}
        maskClosable={false}
        destroyOnHidden
      >
        {entrega && (
          <div className="modal-form">
            <p>
              {entrega.modo === 'ENLACE'
                ? `Envíaselo a ${entrega.nombre}. Sirve una sola vez y vence en 48 horas.`
                : `Dásela a ${entrega.nombre}. Al entrar la cambia por una suya.`}
            </p>
            <div className="entrega-caja">
              {entrega.modo === 'ENLACE' ? (
                <Input readOnly value={entrega.enlace} onFocus={(evento) => evento.target.select()} />
              ) : (
                <code>{entrega.claveTemporal}</code>
              )}
              <Button
                onClick={() => void copiar((entrega.modo === 'ENLACE' ? entrega.enlace : entrega.claveTemporal) ?? '')}
              >
                Copiar
              </Button>
            </div>
            <p className="entrega-nota">No se vuelve a mostrar.</p>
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
