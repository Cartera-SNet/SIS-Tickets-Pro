import { Button, Form, Input, InputNumber, Modal, Select } from 'antd';
import { useEffect, useMemo, useState } from 'react';
import { useAlerta } from '../ui/alerta';
import { useEmpresaActiva } from '../ui/empresa-activa';
import { Link, useOutletContext } from 'react-router-dom';
import { ErrorHttp, type Sesion, api } from '../api/http';

/**
 * Flujo según Documentación SIS Mesa de Ayuda v3.1:
 * Inventario (obligatorio) → Planes (tipo + frecuencia + checklist + alcance)
 * → Órdenes automáticas (~15 días antes) → Calendario
 * → Técnico ejecuta checklist → Acta (técnico + jefe de área/delegado)
 * Cumplimiento = órdenes con acta firmada / órdenes programadas.
 */

type Equipo = {
  id: string;
  placa: string | null;
  serial: string | null;
  tipo: string;
  estado: string;
  sede: { nombre: string } | null;
  empresa?: { nombre: string; codigo: string } | null;
};
type Plan = {
  id: string;
  nombre: string;
  tipoEquipo: string;
  frecuencia: string;
  anticipacionDias?: number;
  equiposCubiertos?: number;
  itemsChecklist?: number;
  activo?: boolean;
};
type TipoInventario = { tipo: string; equipos: number };
type Dia = {
  id: string;
  numero: string;
  fecha: string;
  estado: string;
  sede: string;
  area?: string;
  tipo: string;
  placa?: string | null;
  tecnico: string;
};
type DiaCalendario = { clave: string; numero: number; items: Dia[] };
type Medida = { programadas: number; conActa: number; porcentaje: number };
type Parametros = { anticipacionOrdenesDias: number };

const ETIQUETA_ESTADO: Record<string, string> = {
  PROGRAMADA: 'Programado',
  ASIGNADA: 'Asignada',
  EN_EJECUCION: 'En ejecución',
  PENDIENTE_DE_FIRMA: 'Pendiente de firma',
  CERRADA_CON_ACTA: 'Ejecutado con acta',
  REPROGRAMADA: 'Reprogramada',
  VENCIDA: 'Vencido',
};

const ETIQUETA_FREQ: Record<string, string> = {
  TRIMESTRAL: 'Trimestral',
  SEMESTRAL: 'Semestral',
  ANUAL: 'Anual',
};

function checklistBase(tipo: string) {
  const stamp = Date.now();
  return [
    { id: `chk-${stamp}-1`, texto: `Limpieza general (${tipo})`, obligatorio: true, tipo: 'casilla' as const },
    { id: `chk-${stamp}-2`, texto: 'Verificación de encendido / estado', obligatorio: true, tipo: 'casilla' as const },
    { id: `chk-${stamp}-3`, texto: 'Observaciones del técnico', obligatorio: false, tipo: 'valor' as const },
  ];
}

export function PreventivoPage() {
  const { sedeId: sedeActiva } = useEmpresaActiva();
  const sede = sedeActiva ? `sede=${sedeActiva}` : '';
  const conSede = (ruta: string) => (sede ? `${ruta}${ruta.includes('?') ? '&' : '?'}${sede}` : ruta);
  const sesion = useOutletContext<Sesion | null>();
  const [equipos, setEquipos] = useState<Equipo[]>([]);
  const [planes, setPlanes] = useState<Plan[]>([]);
  const [tipos, setTipos] = useState<TipoInventario[]>([]);
  const [dias, setDias] = useState<Dia[]>([]);
  const [medida, setMedida] = useState<Medida | null>(null);
  const [parametros, setParametros] = useState<Parametros>({ anticipacionOrdenesDias: 15 });
  const alertar = useAlerta();
  const [guardandoParam, setGuardandoParam] = useState(false);
  const [creandoPlan, setCreandoPlan] = useState(false);
  const [diaModal, setDiaModal] = useState<DiaCalendario | null>(null);
  const [formPlan] = Form.useForm();
  const ahora = new Date();
  const mes = ahora.toISOString().slice(0, 7);
  const siguiente = new Date(ahora.getFullYear(), ahora.getMonth() + 1, 1);
  const mesSiguiente = siguiente.toISOString().slice(0, 7);
  const nombreMes = ahora.toLocaleDateString('es-CO', { month: 'long', year: 'numeric' });
  const puedeEditar = Boolean(
    sesion?.permisos.includes('catalogos.editar') ||
    sesion?.permisos.includes('configuracion.editar') ||
    sesion?.permisos.includes('preventivo.ejecutar'),
  );

  function cargar() {
    api<Equipo[]>(conSede('/api/preventivo/equipos'))
      .then(setEquipos)
      .catch(() => setEquipos([]));
    api<Plan[]>(conSede('/api/preventivo/planes'))
      .then(setPlanes)
      .catch(() => setPlanes([]));
    api<TipoInventario[]>(conSede('/api/preventivo/tipos'))
      .then(setTipos)
      .catch(() => setTipos([]));
    api<Parametros>('/api/preventivo/parametros')
      .then(setParametros)
      .catch(() => setParametros({ anticipacionOrdenesDias: 15 }));
    Promise.all([
      api<Dia[]>(conSede(`/api/preventivo/calendario?mes=${mes}`)),
      api<Dia[]>(conSede(`/api/preventivo/calendario?mes=${mesSiguiente}`)),
    ])
      .then(([actual, proximo]) => setDias([...actual, ...proximo]))
      .catch(() => setDias([]));
    api<Medida>(conSede(`/api/preventivo/cumplimiento?desde=${mes}-01&hasta=${mesSiguiente}-01`))
      .then(setMedida)
      .catch(() => setMedida(null));
  }

  useEffect(() => {
    cargar();
  }, [sedeActiva]);

  useEffect(() => {
    if (!tipos.length) return;
    if (!formPlan.getFieldValue('tipoEquipo')) {
      formPlan.setFieldsValue({
        tipoEquipo: tipos[0].tipo,
        frecuencia: 'TRIMESTRAL',
        nombre: `Preventivo ${tipos[0].tipo}`,
        anticipacionDias: parametros.anticipacionOrdenesDias,
      });
    }
  }, [tipos, parametros.anticipacionOrdenesDias, formPlan]);

  async function generarOrdenes() {
    try {
      const cuerpo = await api<{ creadas: string[] }>('/api/preventivo/generar', { method: 'POST' });
      alertar(
        cuerpo.creadas.length
          ? `Órdenes generadas: ${cuerpo.creadas.join(', ')}. Aparecen en el calendario.`
          : `No hay visitas dentro de los ${parametros.anticipacionOrdenesDias} días de anticipación. Revisa planes e inventario.`,
        cuerpo.creadas.length ? 'success' : 'info',
      );
      cargar();
    } catch (error) {
      alertar(error instanceof ErrorHttp ? error.message : 'No se generaron órdenes.');
    }
  }

  async function guardarParametros() {
    setGuardandoParam(true);
    try {
      const cuerpo = await api<Parametros>('/api/preventivo/parametros', {
        method: 'PATCH',
        body: { anticipacionOrdenesDias: parametros.anticipacionOrdenesDias },
      });
      setParametros(cuerpo);
      alertar(`Anticipación: ${cuerpo.anticipacionOrdenesDias} días (como indica el documento funcional).`, 'success');
      cargar();
    } catch (error) {
      alertar(error instanceof ErrorHttp ? error.message : 'No se guardó el parámetro.');
    } finally {
      setGuardandoParam(false);
    }
  }

  async function crearPlan(valores: {
    nombre: string;
    tipoEquipo: string;
    frecuencia: 'TRIMESTRAL' | 'SEMESTRAL' | 'ANUAL';
    anticipacionDias: number;
  }) {
    setCreandoPlan(true);
    try {
      await api('/api/preventivo/planes', {
        method: 'POST',
        body: {
          nombre: valores.nombre,
          tipoEquipo: valores.tipoEquipo,
          frecuencia: valores.frecuencia,
          anticipacionDias: valores.anticipacionDias,
          items: checklistBase(valores.tipoEquipo),
        },
      });
      alertar(
        `Plan «${valores.nombre}» listo para el tipo ${valores.tipoEquipo}. Ahora genera las órdenes para verlas en el calendario.`,
        'success',
      );
      formPlan.resetFields();
      formPlan.setFieldsValue({
        frecuencia: 'TRIMESTRAL',
        anticipacionDias: parametros.anticipacionOrdenesDias,
      });
      cargar();
    } catch (error) {
      alertar(error instanceof ErrorHttp ? error.message : 'No se creó el plan.');
    } finally {
      setCreandoPlan(false);
    }
  }

  const celdas = useMemo(() => {
    const [anio, mesNum] = mes.split('-').map(Number);
    const inicio = new Date(anio, mesNum - 1, 1);
    const fin = new Date(anio, mesNum, 0);
    const offset = (inicio.getDay() + 6) % 7;
    const total = offset + fin.getDate();
    const semanas = Math.ceil(total / 7) * 7;
    const porDia = new Map<string, Dia[]>();
    for (const dia of dias) {
      const clave = new Date(dia.fecha).toISOString().slice(0, 10);
      const lista = porDia.get(clave) ?? [];
      lista.push(dia);
      porDia.set(clave, lista);
    }
    return Array.from({ length: semanas }, (_, indice) => {
      const diaMes = indice - offset + 1;
      if (diaMes < 1 || diaMes > fin.getDate()) {
        return { clave: `vacio-${indice}`, numero: 0, items: [] as Dia[] };
      }
      const fecha = new Date(anio, mesNum - 1, diaMes);
      const clave = fecha.toISOString().slice(0, 10);
      return { clave, numero: diaMes, items: porDia.get(clave) ?? [] };
    });
  }, [dias, mes]);

  const vencidos = dias.filter((d) => d.estado === 'VENCIDA').length;
  const ejecutados = dias.filter((d) => d.estado === 'CERRADA_CON_ACTA').length;
  const tiposSinPlan = tipos.filter(
    (item) => !planes.some((plan) => plan.tipoEquipo.toLowerCase() === item.tipo.toLowerCase()),
  );
  const pasoInventario = equipos.length > 0;
  const pasoPlanes = planes.length > 0;
  const pasoOrdenes = dias.length > 0;

  return (
    <section>
      <div className="pagina-cabecera">
        <div>
          <h1>Mantenimiento preventivo · {nombreMes}</h1>
          <p>
            Flujo del documento: inventario → planes → órdenes automáticas → checklist en sitio → acta (técnico + jefe
            de área). Sin inventario no hay planes.
          </p>
        </div>
        <Button
          type="primary"
          onClick={() => void generarOrdenes()}
          disabled={!pasoInventario || !pasoPlanes}
          title={!pasoPlanes ? 'Primero crea un plan' : 'Genera las órdenes dentro de la anticipación'}
        >
          Generar órdenes ahora
        </Button>
      </div>

      <ol className="flujo-pasos">
        <li
          className="panel-tarjeta"
          style={{
            margin: 0,
            borderLeft: pasoInventario ? '3px solid var(--success, #22c55e)' : '3px solid var(--warning, #f59e0b)',
          }}
        >
          <strong>1. Inventario</strong>
          <p style={{ margin: '6px 0 0', fontSize: 13 }}>
            {pasoInventario ? `${equipos.length} equipo(s)` : 'Falta cargar equipos'} ·{' '}
            <Link to="/inventario">Abrir inventario</Link>
          </p>
        </li>
        <li
          className="panel-tarjeta"
          style={{
            margin: 0,
            borderLeft: pasoPlanes ? '3px solid var(--success, #22c55e)' : '3px solid var(--warning, #f59e0b)',
          }}
        >
          <strong>2. Planes</strong>
          <p style={{ margin: '6px 0 0', fontSize: 13 }}>
            {pasoPlanes ? `${planes.length} plan(es)` : 'Crea el plan abajo'} · tipo + frecuencia + checklist
          </p>
        </li>
        <li
          className="panel-tarjeta"
          style={{
            margin: 0,
            borderLeft: pasoOrdenes ? '3px solid var(--success, #22c55e)' : '3px solid var(--text-muted)',
          }}
        >
          <strong>3. Órdenes</strong>
          <p style={{ margin: '6px 0 0', fontSize: 13 }}>
            Automáticas {parametros.anticipacionOrdenesDias} d antes · {dias.length} en calendario
          </p>
        </li>
        <li className="panel-tarjeta" style={{ margin: 0 }}>
          <strong>4. Checklist y acta</strong>
          <p style={{ margin: '6px 0 0', fontSize: 13 }}>
            El técnico completa la orden; el acta exige ítems obligatorios.
          </p>
        </li>
      </ol>

      <div className="kpis kpis-cuatro">
        <article className="kpi azul">
          <span>Programados</span>
          <strong>{medida?.programadas ?? dias.length}</strong>
        </article>
        <article className="kpi verde">
          <span>Ejecutados con acta</span>
          <strong>{medida?.conActa ?? ejecutados}</strong>
        </article>
        <article className="kpi">
          <span>Cumplimiento del plan</span>
          <strong>{medida?.porcentaje ?? 0}%</strong>
        </article>
        <article className="kpi" style={{ borderLeftColor: 'var(--danger)' }}>
          <span>Vencidos</span>
          <strong>{vencidos}</strong>
        </article>
      </div>

      {/* Pantalla 22 del documento: planes e inventario */}
      <article className="panel-tarjeta" id="crear-plan" style={{ marginBottom: 14 }}>
        <div className="pagina-cabecera" style={{ marginBottom: 8 }}>
          <h2 style={{ margin: 0 }}>Planes preventivos</h2>
          <div className="filtros-fila" style={{ alignItems: 'center' }}>
            <span style={{ fontSize: 13, color: 'var(--text-muted)' }}>
              Anticipación {parametros.anticipacionOrdenesDias} d
            </span>
            {puedeEditar && (
              <>
                <InputNumber
                  min={1}
                  max={90}
                  value={parametros.anticipacionOrdenesDias}
                  onChange={(valor) =>
                    setParametros({ anticipacionOrdenesDias: Number(valor ?? parametros.anticipacionOrdenesDias) })
                  }
                />
                <Button loading={guardandoParam} onClick={() => void guardarParametros()}>
                  Guardar
                </Button>
              </>
            )}
          </div>
        </div>
        <p style={{ marginTop: 0 }}>
          El plan define <strong>tipo de equipo</strong>, <strong>frecuencia</strong>, <strong>checklist</strong> y qué
          equipos del inventario cubre. Las órdenes se generan solas según esa anticipación.
        </p>

        <table className="tabla-sis">
          <thead>
            <tr>
              <th>Plan</th>
              <th>Tipo</th>
              <th>Frecuencia</th>
              <th>Equipos</th>
              <th>Checklist</th>
              <th>Anticip.</th>
            </tr>
          </thead>
          <tbody>
            {planes.map((plan) => (
              <tr key={plan.id}>
                <td>{plan.nombre}</td>
                <td>{plan.tipoEquipo}</td>
                <td>{ETIQUETA_FREQ[plan.frecuencia] ?? plan.frecuencia}</td>
                <td>{plan.equiposCubiertos ?? 0}</td>
                <td>{plan.itemsChecklist ?? 0} ítems</td>
                <td>{plan.anticipacionDias ?? parametros.anticipacionOrdenesDias} d</td>
              </tr>
            ))}
          </tbody>
        </table>
        {planes.length === 0 && (
          <div className="info-discreta">
            Aún no hay planes. Configura uno con un tipo que ya exista en el inventario.
          </div>
        )}
        {tiposSinPlan.length > 0 && (
          <div className="info-discreta">
            Tipos del inventario sin plan: {tiposSinPlan.map((t) => `${t.tipo} (${t.equipos})`).join(', ')}.
          </div>
        )}

        {!pasoInventario ? (
          <div className="info-discreta">
            Primero carga el inventario en <Link to="/inventario">Inventario</Link> (placa/serial, tipo, sede). El Excel
            solo sirve para cargar ese inventario inicial.
          </div>
        ) : (
          <Form
            form={formPlan}
            layout="vertical"
            style={{ maxWidth: 720, marginTop: 16 }}
            onFinish={(valores) => void crearPlan(valores)}
            initialValues={{
              frecuencia: 'TRIMESTRAL',
              anticipacionDias: parametros.anticipacionOrdenesDias,
            }}
          >
            <h3 style={{ marginTop: 0 }}>Configurar plan</h3>
            <Form.Item name="nombre" label="Nombre del plan" rules={[{ required: true, min: 3 }]}>
              <Input placeholder="Preventivo PC" />
            </Form.Item>
            <Form.Item
              name="tipoEquipo"
              label="Tipo de equipo (desde inventario)"
              rules={[{ required: true, message: 'Elige un tipo del inventario' }]}
            >
              <Select
                options={tipos.map((item) => ({
                  value: item.tipo,
                  label: `${item.tipo} · ${item.equipos} equipo(s)`,
                }))}
                onChange={(tipo) => formPlan.setFieldsValue({ nombre: `Preventivo ${tipo}` })}
              />
            </Form.Item>
            <div className="filtros-fila">
              <Form.Item name="frecuencia" label="Frecuencia" rules={[{ required: true }]} style={{ flex: 1 }}>
                <Select options={Object.entries(ETIQUETA_FREQ).map(([value, label]) => ({ value, label }))} />
              </Form.Item>
              <Form.Item
                name="anticipacionDias"
                label="Anticipación (días)"
                rules={[{ required: true }]}
                style={{ width: 180 }}
              >
                <InputNumber min={1} max={90} style={{ width: '100%' }} />
              </Form.Item>
            </div>
            <p style={{ color: 'var(--text-muted)', fontSize: 13, marginTop: -8 }}>
              Checklist base: limpieza, verificación y observaciones (ítems obligatorios para poder generar el acta).
            </p>
            <div className="filtros-fila">
              <Button type="primary" htmlType="submit" loading={creandoPlan} size="large">
                Guardar plan
              </Button>
              <Button onClick={() => void generarOrdenes()} disabled={!pasoPlanes && planes.length === 0}>
                Generar órdenes ahora
              </Button>
            </div>
          </Form>
        )}
      </article>

      <div className="panel-rejilla">
        {/* Pantalla 21: calendario */}
        <article className="panel-tarjeta">
          <h2>Calendario de órdenes</h2>
          <p style={{ marginTop: 0, fontSize: 13, color: 'var(--text-muted)' }}>
            Órdenes preventivas del mes (PV-…). Haz clic en un día para ver la programación.
          </p>
          <div className="calendario-mes" aria-label="Calendario del mes">
            {['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'].map((dia) => (
              <div key={dia} style={{ color: 'var(--text-muted)', fontSize: '0.75rem', padding: '0 6px' }}>
                {dia}
              </div>
            ))}
            {celdas.map((celda) => (
              <button
                key={celda.clave}
                type="button"
                className={`calendario-dia${celda.numero > 0 ? ' calendario-dia-activo' : ''}${celda.items.length ? ' calendario-dia-con-ordenes' : ''}`}
                disabled={celda.numero <= 0}
                onClick={() => celda.numero > 0 && setDiaModal(celda)}
                aria-label={
                  celda.numero > 0
                    ? `Día ${celda.numero}, ${celda.items.length} orden${celda.items.length === 1 ? '' : 'es'}`
                    : undefined
                }
              >
                {celda.numero > 0 && <header>{celda.numero}</header>}
                {celda.items.map((item) => (
                  <span
                    key={item.id}
                    className={`cal-${item.estado}`}
                    title={`${item.numero} · ${item.tipo} · ${item.sede} · ${item.tecnico}`}
                  >
                    {item.tipo}
                  </span>
                ))}
              </button>
            ))}
          </div>
          <p style={{ marginTop: 12, fontSize: '0.85rem', color: 'var(--sis-texto-suave)' }}>
            {Object.values(ETIQUETA_ESTADO).slice(0, 5).join(' · ')}
          </p>
        </article>

        <Modal
          open={Boolean(diaModal)}
          onCancel={() => setDiaModal(null)}
          footer={[
            <Button key="cerrar" type="primary" onClick={() => setDiaModal(null)}>
              Cerrar
            </Button>,
          ]}
          title={diaModal ? `Programación · ${diaModal.numero} de ${nombreMes}` : 'Programación'}
          width={560}
          destroyOnClose
        >
          {diaModal && diaModal.items.length === 0 && (
            <p style={{ margin: 0, color: 'var(--text-muted)' }}>No hay órdenes programadas en este día.</p>
          )}
          {diaModal && diaModal.items.length > 0 && (
            <ul className="calendario-modal-lista">
              {diaModal.items.map((item) => (
                <li key={item.id} className="calendario-modal-item">
                  <div className="calendario-modal-cabecera">
                    <strong>{item.numero}</strong>
                    <span className={`cal-${item.estado} calendario-modal-estado`}>
                      {ETIQUETA_ESTADO[item.estado] ?? item.estado}
                    </span>
                  </div>
                  <dl className="calendario-modal-datos">
                    <div>
                      <dt>Equipo</dt>
                      <dd>
                        {item.tipo}
                        {item.placa ? ` · ${item.placa}` : ''}
                      </dd>
                    </div>
                    <div>
                      <dt>Sede</dt>
                      <dd>{item.sede || '—'}</dd>
                    </div>
                    <div>
                      <dt>Área</dt>
                      <dd>{item.area || '—'}</dd>
                    </div>
                    <div>
                      <dt>Técnico</dt>
                      <dd>{item.tecnico || 'Sin técnico'}</dd>
                    </div>
                    <div>
                      <dt>Fecha</dt>
                      <dd>
                        {new Date(item.fecha).toLocaleString('es-CO', {
                          dateStyle: 'medium',
                          timeStyle: 'short',
                        })}
                      </dd>
                    </div>
                  </dl>
                </li>
              ))}
            </ul>
          )}
        </Modal>

        <article className="panel-tarjeta">
          <div className="pagina-cabecera" style={{ marginBottom: 8 }}>
            <h2 style={{ margin: 0 }}>Inventario (base del módulo)</h2>
            <Link to="/inventario">Administrar inventario</Link>
          </div>
          <p style={{ marginTop: 0, fontSize: 13, color: 'var(--text-muted)' }}>
            Placa/serial, tipo, sede. El Excel solo carga este inventario; no reemplaza los planes.
          </p>
          <table className="tabla-sis">
            <thead>
              <tr>
                <th>Equipo</th>
                <th>Tipo</th>
                <th>Sede</th>
              </tr>
            </thead>
            <tbody>
              {equipos.slice(0, 10).map((equipo) => (
                <tr key={equipo.id}>
                  <td>
                    <Link to={`/preventivo/equipos/${equipo.id}`}>{equipo.placa ?? equipo.serial ?? 'Sin placa'}</Link>
                  </td>
                  <td>{equipo.tipo}</td>
                  <td>{equipo.sede?.nombre ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {equipos.length === 0 && (
            <p>
              Sin equipos. Cárgalos en <Link to="/inventario">Inventario</Link> (manual o Excel) antes de crear planes.
            </p>
          )}
        </article>
      </div>
    </section>
  );
}
