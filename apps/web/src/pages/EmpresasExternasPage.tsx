import { Button, Input, Modal, Radio, Select } from 'antd';
import { useCallback, useEffect, useState } from 'react';
import { ConfigSubnav } from '../components/ConfigSubnav';
import { ErrorHttp, api } from '../api/http';
import { useAlerta } from '../ui/alerta';
import { useAvisarEnVista } from '../ui/avisar';
import { useOrdenTabla } from '../ui/orden';
import { PantallaVacia } from '../components/PantallaVacia';
import { CamposRolPersona, type RolPersona } from '../components/CamposRolPersona';

type Empresa = {
  id: string;
  nombre: string;
  nit: string | null;
  contacto: string | null;
  activo: boolean;
  cuentas: number;
};
type Cuenta = {
  id: string;
  nombre: string;
  correoNotificaciones: string | null;
  usuarioLocal: string | null;
  activo: boolean;
  estadoAcceso: 'ACTIVA' | 'CLAVE_TEMPORAL' | 'INVITADA' | 'SIN_ACCESO';
  sede: { id: string; nombre: string } | null;
  rol?: RolPersona;
};
type Modo = 'ENLACE' | 'CLAVE';
type Entrega = { nombre: string; modo: Modo; enlace?: string; claveTemporal?: string };

const ESTADO_ACCESO: Record<Cuenta['estadoAcceso'], { texto: string; clase: string }> = {
  ACTIVA: { texto: 'Con clave', clase: 'chip chip-ok' },
  CLAVE_TEMPORAL: { texto: 'Clave temporal', clase: 'chip chip-info' },
  INVITADA: { texto: 'Falta crear clave', clase: 'chip chip-info' },
  SIN_ACCESO: { texto: 'Sin acceso', clase: 'chip chip-peligro' },
};

const VACIA = { id: '', nombre: '', nit: '', contacto: '' };
const ROLES_GRUPO: readonly RolPersona[] = ['SOLICITANTE', 'TECNICO', 'ADMINISTRADOR'];
const NUEVA = {
  empresaId: '',
  nombres: '',
  apellidos: '',
  correo: '',
  usuario: '',
  rol: 'SOLICITANTE' as RolPersona,
  niveles: [] as string[],
  modo: 'ENLACE' as Modo,
};
const ETIQUETA_ROL: Record<RolPersona, string> = {
  SOLICITANTE: 'Solicitante',
  TECNICO: 'Técnico',
  ADMINISTRADOR: 'Administrador',
};

/** Empresas que no están en Esculapio y las personas que entran con correo o usuario y clave propia. */
export function EmpresasExternasPage() {
  const alertar = useAlerta();
  const avisar = useAvisarEnVista();
  const [empresas, setEmpresas] = useState<Empresa[]>([]);
  const [cuentas, setCuentas] = useState<Cuenta[]>([]);
  const [filtro, setFiltro] = useState('');
  const [empresaForm, setEmpresaForm] = useState<typeof VACIA | null>(null);
  const [cuentaForm, setCuentaForm] = useState<typeof NUEVA | null>(null);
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
    api<Empresa[]>('/api/externas/empresas')
      .then(setEmpresas)
      .catch((fallo: unknown) => alertar(fallo instanceof ErrorHttp ? fallo.message : 'No se cargaron las empresas.'));
    api<Cuenta[]>(`/api/externas/cuentas${filtro ? `?empresaId=${filtro}` : ''}`)
      .then(setCuentas)
      .catch((fallo: unknown) => alertar(fallo instanceof ErrorHttp ? fallo.message : 'No se cargaron las personas.'));
  }, [filtro, alertar]);

  useEffect(cargar, [cargar]);

  async function guardarEmpresa() {
    if (!empresaForm) return;
    if (empresaForm.nombre.trim().length < 2) return setError('Escribe el nombre de la empresa.');
    setError('');
    setOcupado(true);
    try {
      const cuerpo = { nombre: empresaForm.nombre, nit: empresaForm.nit, contacto: empresaForm.contacto };
      if (empresaForm.id) await api(`/api/externas/empresas/${empresaForm.id}`, { method: 'PATCH', body: cuerpo });
      else await api('/api/externas/empresas', { method: 'POST', body: cuerpo });
      setEmpresaForm(null);
      avisar('Empresa guardada.');
      cargar();
    } catch (fallo) {
      setError(fallo instanceof ErrorHttp ? fallo.message : 'No se pudo guardar.');
    } finally {
      setOcupado(false);
    }
  }

  async function guardarCuenta() {
    if (!cuentaForm) return;
    setIntento(true);
    if (!cuentaForm.empresaId) return setError('Elige la empresa.');
    if (!cuentaForm.nombres.trim() || !cuentaForm.apellidos.trim()) return setError('Escribe nombres y apellidos.');
    if (!cuentaForm.correo.trim() && !cuentaForm.usuario.trim()) return setError('Escribe el correo o el usuario (al menos uno de los dos).');
    if (cuentaForm.rol === 'TECNICO' && cuentaForm.niveles.length === 0) return setError('Elige al menos un nivel.');
    setError('');
    setOcupado(true);
    try {
      const creada = await api<{ enlace?: string; claveTemporal?: string; modo: Modo }>('/api/externas/cuentas', {
        method: 'POST',
        body: {
          ...cuentaForm,
          correo: cuentaForm.correo.trim() || undefined,
          usuario: cuentaForm.usuario.trim() || undefined,
          niveles: cuentaForm.rol === 'TECNICO' ? cuentaForm.niveles : undefined,
        },
      });
      setEntrega({ nombre: `${cuentaForm.nombres.trim()} ${cuentaForm.apellidos.trim()}`, ...creada });
      setCuentaForm(null);
      cargar();
    } catch (fallo) {
      setError(fallo instanceof ErrorHttp ? fallo.message : 'No se pudo crear la cuenta.');
    } finally {
      setOcupado(false);
    }
  }

  async function accesoNuevo(cuenta: Cuenta, modo: Modo) {
    const creada = await api<{ enlace?: string; claveTemporal?: string; modo: Modo }>(
      `/api/externas/cuentas/${cuenta.id}/acceso`,
      {
        method: 'POST',
        body: { modo },
      },
    );
    setEntrega({ nombre: cuenta.nombre, ...creada });
    cargar();
  }

  function preguntarAcceso(cuenta: Cuenta, modo: Modo) {
    setPregunta({
      titulo: modo === 'ENLACE' ? 'Enlace nuevo' : 'Clave temporal nueva',
      texto: `La clave actual de ${cuenta.nombre} dejará de servir.`,
      boton: 'Continuar',
      accion: () => accesoNuevo(cuenta, modo),
    });
  }

  function preguntarEstado(cuenta: Cuenta) {
    const activar = !cuenta.activo;
    setPregunta({
      titulo: activar ? 'Activar persona' : 'Desactivar persona',
      texto: activar ? `${cuenta.nombre} podrá entrar de nuevo.` : `${cuenta.nombre} ya no podrá entrar.`,
      boton: activar ? 'Activar' : 'Desactivar',
      accion: async () => {
        await api(`/api/externas/cuentas/${cuenta.id}/estado`, { method: 'PATCH', body: { activo: activar } });
        cargar();
      },
    });
  }

  function preguntarEmpresa(empresa: Empresa) {
    const activar = !empresa.activo;
    setPregunta({
      titulo: activar ? 'Activar empresa' : 'Desactivar empresa',
      texto: activar ? `Sus personas podrán entrar de nuevo.` : `Nadie de ${empresa.nombre} podrá entrar.`,
      boton: activar ? 'Activar' : 'Desactivar',
      accion: async () => {
        await api(`/api/externas/empresas/${empresa.id}`, { method: 'PATCH', body: { activo: activar } });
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

  const activas = empresas.filter((empresa) => empresa.activo);

  const { ordenadas: empresasOrdenadas, titulo: tituloEmpresas } = useOrdenTabla(empresas, {
    nombre: (fila) => fila.nombre,
    nit: (fila) => fila.nit,
    contacto: (fila) => fila.contacto,
    personas: (fila) => fila.cuentas,
    estado: (fila) => (fila.activo ? 0 : 1),
  });
  const { ordenadas: cuentasOrdenadas, titulo: tituloCuentas } = useOrdenTabla(cuentas, {
    nombre: (fila) => fila.nombre,
    empresa: (fila) => fila.sede?.nombre,
    rol: (fila) => fila.rol,
    correo: (fila) => fila.correoNotificaciones,
    acceso: (fila) => fila.estadoAcceso,
    estado: (fila) => (fila.activo ? 0 : 1),
  });

  return (
    <section className="config-page">
      <ConfigSubnav actual="Empresas externas" />
      <div className="pagina-cabecera">
        <div>
          <h1>Empresas externas</h1>
          <p>Empresas que no están en Esculapio. Sus personas entran con correo o usuario y clave propia.</p>
        </div>
        <Button
          type="primary"
          onClick={() => {
            setError('');
            setEmpresaForm({ ...VACIA });
          }}
        >
          Nueva empresa
        </Button>
      </div>

      <article className="tabla-caja">
        {empresas.length === 0 ? (
          <PantallaVacia
            titulo="Sin empresas externas"
            texto="Crea la primera con «Nueva empresa»."
            accion={{
              texto: 'Nueva empresa',
              alPulsar: () => {
                setError('');
                setEmpresaForm({ ...VACIA });
              },
            }}
          />
        ) : (
          <div className="tabla-scroll">
            <table className="tabla-sis tabla-externas tabla-externas-tarjetas">
              <thead>
                <tr>
                  {tituloEmpresas('nombre', 'Empresa')}
                  {tituloEmpresas('nit', 'NIT')}
                  {tituloEmpresas('contacto', 'Contacto')}
                  {tituloEmpresas('personas', 'Personas')}
                  {tituloEmpresas('estado', 'Estado')}
                  <th />
                </tr>
              </thead>
              <tbody>
                {empresasOrdenadas.map((empresa) => (
                  <tr key={empresa.id}>
                    <td>
                      <strong>{empresa.nombre}</strong>
                    </td>
                    <td>{empresa.nit ?? '—'}</td>
                    <td>{empresa.contacto ?? '—'}</td>
                    <td>{empresa.cuentas}</td>
                    <td>
                      <span className={empresa.activo ? 'chip chip-ok' : 'chip chip-peligro'}>
                        {empresa.activo ? 'Activa' : 'Inactiva'}
                      </span>
                    </td>
                    <td className="acciones-externas">
                      <div className="acciones-caja">
                        <Button
                          size="small"
                          onClick={() => {
                            setError('');
                            setEmpresaForm({
                              id: empresa.id,
                              nombre: empresa.nombre,
                              nit: empresa.nit ?? '',
                              contacto: empresa.contacto ?? '',
                            });
                          }}
                        >
                          Editar
                        </Button>
                        <Button size="small" onClick={() => preguntarEmpresa(empresa)}>
                          {empresa.activo ? 'Desactivar' : 'Activar'}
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

      <div className="pagina-cabecera externas-segunda">
        <div>
          <h2>Personas</h2>
        </div>
        <div className="externas-acciones">
          <Select
            allowClear
            placeholder="Todas las empresas"
            className="externas-filtro"
            value={filtro || undefined}
            options={empresas.map((empresa) => ({ value: empresa.id, label: empresa.nombre }))}
            onChange={(valor) => setFiltro(valor ?? '')}
          />
          <Button
            type="primary"
            disabled={activas.length === 0}
            onClick={() => {
              setError('');
              setIntento(false);
              setCuentaForm({ ...NUEVA, empresaId: activas.length === 1 ? activas[0]!.id : '' });
            }}
          >
            Nueva persona
          </Button>
        </div>
      </div>

      <article className="tabla-caja">
        {cuentas.length === 0 ? (
          <PantallaVacia
            titulo="Sin personas"
            texto={activas.length === 0 ? 'Primero crea una empresa.' : 'Agrega la primera con «Nueva persona».'}
          />
        ) : (
          <div className="tabla-scroll">
            <table className="tabla-sis tabla-externas tabla-personas tabla-externas-tarjetas">
              <thead>
                <tr>
                  {tituloCuentas('nombre', 'Nombre')}
                  {tituloCuentas('empresa', 'Empresa')}
                  {tituloCuentas('rol', 'Rol')}
                  {tituloCuentas('correo', 'Correo y usuario')}
                  {tituloCuentas('acceso', 'Acceso')}
                  {tituloCuentas('estado', 'Estado')}
                  <th />
                </tr>
              </thead>
              <tbody>
                {cuentasOrdenadas.map((cuenta) => (
                  <tr key={cuenta.id}>
                    <td>
                      <strong>{cuenta.nombre}</strong>
                    </td>
                    <td>{cuenta.sede?.nombre ?? '—'}</td>
                    <td>{cuenta.rol ? ETIQUETA_ROL[cuenta.rol] : '—'}</td>
                    <td>
                      {cuenta.correoNotificaciones ?? '—'}
                      {cuenta.usuarioLocal ? <small className="celda-sub">{cuenta.usuarioLocal}</small> : null}
                    </td>
                    <td>
                      <span className={ESTADO_ACCESO[cuenta.estadoAcceso].clase}>
                        {ESTADO_ACCESO[cuenta.estadoAcceso].texto}
                      </span>
                    </td>
                    <td>
                      <span className={cuenta.activo ? 'chip chip-ok' : 'chip chip-peligro'}>
                        {cuenta.activo ? 'Activa' : 'Inactiva'}
                      </span>
                    </td>
                    <td className="acciones-externas">
                      <div className="acciones-caja acciones-largas">
                        <Button size="small" onClick={() => preguntarAcceso(cuenta, 'ENLACE')}>
                          Enlace nuevo
                        </Button>
                        <Button size="small" onClick={() => preguntarAcceso(cuenta, 'CLAVE')}>
                          Clave temporal
                        </Button>
                        <Button size="small" onClick={() => preguntarEstado(cuenta)}>
                          {cuenta.activo ? 'Desactivar' : 'Activar'}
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
        open={empresaForm !== null}
        centered
        title={empresaForm?.id ? 'Editar empresa' : 'Nueva empresa'}
        okText="Guardar"
        cancelText="Cancelar"
        confirmLoading={ocupado}
        onOk={() => void guardarEmpresa()}
        onCancel={() => setEmpresaForm(null)}
        destroyOnHidden
      >
        {empresaForm && (
          <div className="modal-form">
            <label>
              <span>Nombre</span>
              <Input
                autoFocus
                maxLength={120}
                value={empresaForm.nombre}
                style={{ textTransform: 'uppercase' }}
                onChange={(evento) => setEmpresaForm({ ...empresaForm, nombre: evento.target.value })}
              />
            </label>
            <label>
              <span>NIT</span>
              <Input
                maxLength={40}
                value={empresaForm.nit}
                onChange={(evento) => setEmpresaForm({ ...empresaForm, nit: evento.target.value })}
              />
            </label>
            <label>
              <span>Contacto</span>
              <Input
                maxLength={120}
                value={empresaForm.contacto}
                onChange={(evento) => setEmpresaForm({ ...empresaForm, contacto: evento.target.value })}
              />
            </label>
            {error && <p className="modal-nombre-error">{error}</p>}
          </div>
        )}
      </Modal>

      <Modal
        open={cuentaForm !== null}
        centered
        title="Nueva persona"
        okText="Crear"
        cancelText="Cancelar"
        confirmLoading={ocupado}
        onOk={() => void guardarCuenta()}
        onCancel={() => setCuentaForm(null)}
        destroyOnHidden
      >
        {cuentaForm && (
          <div className="modal-form">
            <label>
              <span>Empresa</span>
              <Select
                value={cuentaForm.empresaId || undefined}
                placeholder="Elige la empresa"
                options={activas.map((empresa) => ({ value: empresa.id, label: empresa.nombre }))}
                onChange={(valor) => setCuentaForm({ ...cuentaForm, empresaId: valor })}
              />
            </label>
            <label>
              <span>Nombres <b className="obligatorio">*</b></span>
              <Input
                status={intento && !cuentaForm.nombres.trim() ? 'error' : undefined}
                placeholder="Digita los nombres"
                maxLength={80}
                value={cuentaForm.nombres}
                onChange={(evento) => setCuentaForm({ ...cuentaForm, nombres: evento.target.value })}
              />
            </label>
            <label>
              <span>Apellidos <b className="obligatorio">*</b></span>
              <Input
                status={intento && !cuentaForm.apellidos.trim() ? 'error' : undefined}
                placeholder="Digita los apellidos"
                maxLength={80}
                value={cuentaForm.apellidos}
                onChange={(evento) => setCuentaForm({ ...cuentaForm, apellidos: evento.target.value })}
              />
            </label>
            <label>
              <span>Correo <b className="obligatorio">*</b></span>
              <Input
                type="email"
                status={intento && !cuentaForm.correo.trim() && !cuentaForm.usuario.trim() ? 'error' : undefined}
                placeholder="Digita el correo"
                maxLength={120}
                value={cuentaForm.correo}
                onChange={(evento) => setCuentaForm({ ...cuentaForm, correo: evento.target.value })}
              />
            </label>
            <label>
              <span>Usuario <b className="obligatorio">*</b></span>
              <Input
                status={intento && !cuentaForm.correo.trim() && !cuentaForm.usuario.trim() ? 'error' : undefined}
                placeholder="Digita el usuario"
                maxLength={40}
                value={cuentaForm.usuario}
                onChange={(evento) => setCuentaForm({ ...cuentaForm, usuario: evento.target.value })}
              />
            </label>
            <p className="form-ayuda"><b className="obligatorio">*</b> Obligatorios. Del correo y el usuario, escribe al menos uno (o ambos).</p>
            <CamposRolPersona
              roles={ROLES_GRUPO}
              rol={cuentaForm.rol}
              niveles={cuentaForm.niveles}
              alCambiar={(cambio) => setCuentaForm({ ...cuentaForm, ...cambio })}
            />
            <div className="modal-form-grupo">
              <span>Cómo le das el acceso</span>
              <Radio.Group
                value={cuentaForm.modo}
                onChange={(evento) => setCuentaForm({ ...cuentaForm, modo: evento.target.value as Modo })}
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
