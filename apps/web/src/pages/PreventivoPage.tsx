import { Button, Form, Input, InputNumber, Select } from 'antd';
import { useEffect, useMemo, useState } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import { ErrorHttp, type Sesion, api } from '../api/http';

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
type Dia = { id: string; numero: string; fecha: string; estado: string; sede: string; tipo: string; tecnico: string };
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
  const sesion = useOutletContext<Sesion | null>();
  const [equipos, setEquipos] = useState<Equipo[]>([]);
  const [planes, setPlanes] = useState<Plan[]>([]);
  const [tipos, setTipos] = useState<TipoInventario[]>([]);
  const [dias, setDias] = useState<Dia[]>([]);
  const [medida, setMedida] = useState<Medida | null>(null);
  const [parametros, setParametros] = useState<Parametros>({ anticipacionOrdenesDias: 15 });
  const [aviso, setAviso] = useState('');
  const [guardandoParam, setGuardandoParam] = useState(false);
  const [creandoPlan, setCreandoPlan] = useState(false);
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
    api<Equipo[]>('/api/preventivo/equipos').then(setEquipos).catch(() => setEquipos([]));
    api<Plan[]>('/api/preventivo/planes').then(setPlanes).catch(() => setPlanes([]));
    api<TipoInventario[]>('/api/preventivo/tipos').then(setTipos).catch(() => setTipos([]));
    api<Parametros>('/api/preventivo/parametros')
      .then(setParametros)
      .catch(() => setParametros({ anticipacionOrdenesDias: 15 }));
    Promise.all([
      api<Dia[]>(`/api/preventivo/calendario?mes=${mes}`),
      api<Dia[]>(`/api/preventivo/calendario?mes=${mesSiguiente}`),
    ])
      .then(([actual, proximo]) => setDias([...actual, ...proximo]))
      .catch(() => setDias([]));
    api<Medida>(`/api/preventivo/cumplimiento?desde=${mes}-01&hasta=${mesSiguiente}-01`)
      .then(setMedida)
      .catch(() => setMedida(null));
  }

  useEffect(() => {
    cargar();
  }, []);

  useEffect(() => {
    if (!tipos.length) return;
    const actual = formPlan.getFieldValue('tipoEquipo');
    if (!actual) {
      formPlan.setFieldsValue({
        tipoEquipo: tipos[0].tipo,
        frecuencia: 'TRIMESTRAL',
        nombre: `Preventivo ${tipos[0].tipo}`,
        anticipacionDias: parametros.anticipacionOrdenesDias,
      });
    }
  }, [tipos, parametros.anticipacionOrdenesDias, formPlan]);

  async function generar() {
    try {
      const cuerpo = await api<{ creadas: string[] }>('/api/preventivo/generar', { method: 'POST' });
      setAviso(
        cuerpo.creadas.length
          ? `Órdenes: ${cuerpo.creadas.join(', ')}`
          : 'No había visitas dentro de la anticipación. Revisa planes e inventario.',
      );
      cargar();
    } catch (error) {
      setAviso(error instanceof ErrorHttp ? error.message : 'No se generaron órdenes.');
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
      setAviso(`Anticipación actualizada a ${cuerpo.anticipacionOrdenesDias} días (sincronizada con los planes).`);
      cargar();
    } catch (error) {
      setAviso(error instanceof ErrorHttp ? error.message : 'No se guardó el parámetro.');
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
      setAviso(`Plan «${valores.nombre}» creado con el tipo ${valores.tipoEquipo} del inventario.`);
      formPlan.resetFields();
      cargar();
    } catch (error) {
      setAviso(error instanceof ErrorHttp ? error.message : 'No se creó el plan.');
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

  return (
    <section>
      <div className="pagina-cabecera">
        <div>
          <h1>Mantenimiento preventivo · {nombreMes}</h1>
          <p>
            Sincronizado con Inventario ({equipos.length} equipo{equipos.length === 1 ? '' : 's'}). Los planes usan el
            tipo del inventario y la anticipación configurada.
          </p>
        </div>
        <div className="filtros-fila">
          <Button href="#crear-plan">Crear plan</Button>
          <Button type="primary" onClick={() => void generar()} disabled={planes.length === 0 || equipos.length === 0}>
            Generar órdenes
          </Button>
        </div>
      </div>

      {aviso && <p className="aviso-db">{aviso}</p>}

      <div className="kpis" style={{ gridTemplateColumns: 'repeat(4, minmax(0, 1fr))' }}>
        <article className="kpi azul">
          <span>Programados</span>
          <strong>{medida?.programadas ?? dias.length}</strong>
        </article>
        <article className="kpi verde">
          <span>Ejecutados</span>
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

      <article className="panel-tarjeta" style={{ marginBottom: 14 }}>
        <div className="pagina-cabecera" style={{ marginBottom: 8 }}>
          <h2 style={{ margin: 0 }}>Parámetros</h2>
          <Link to="/inventario">Administrar inventario</Link>
        </div>
        <p style={{ marginTop: 0 }}>
          Anticipación para generar órdenes a partir del inventario y los planes activos.
        </p>
        <div className="filtros-fila" style={{ alignItems: 'center' }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            Días de anticipación
            <InputNumber
              min={1}
              max={90}
              value={parametros.anticipacionOrdenesDias}
              disabled={!puedeEditar}
              onChange={(valor) =>
                setParametros({ anticipacionOrdenesDias: Number(valor ?? parametros.anticipacionOrdenesDias) })
              }
            />
          </label>
          {puedeEditar && (
            <Button loading={guardandoParam} onClick={() => void guardarParametros()}>
              Guardar parámetro
            </Button>
          )}
          <span style={{ color: 'var(--text-muted)', fontSize: 13 }}>
            Tipos en inventario: {tipos.map((t) => `${t.tipo} (${t.equipos})`).join(' · ') || 'ninguno'}
          </span>
        </div>
        {tiposSinPlan.length > 0 && (
          <p className="aviso-db" style={{ marginBottom: 0 }}>
            Sin plan para: {tiposSinPlan.map((t) => t.tipo).join(', ')}. Usa el bloque «Crear plan» de abajo.
          </p>
        )}
      </article>

      <article className="panel-tarjeta" id="crear-plan" style={{ marginBottom: 14 }}>
        <h2 style={{ marginTop: 0 }}>Crear plan</h2>
        <p style={{ marginTop: 0 }}>
          Aquí se crea el plan preventivo. Elige un tipo que ya exista en Inventario (ej. PC de PC-1001), frecuencia y
          anticipación. Luego pulsa <strong>Crear plan</strong> y después <strong>Generar órdenes</strong>.
        </p>
        {!tipos.length ? (
          <p className="aviso-db">
            Todavía no hay tipos en inventario. Primero carga equipos en <Link to="/inventario">Inventario</Link>.
          </p>
        ) : puedeEditar ? (
          <Form
            form={formPlan}
            layout="vertical"
            style={{ maxWidth: 640 }}
            onFinish={(valores) => void crearPlan(valores)}
            initialValues={{
              frecuencia: 'TRIMESTRAL',
              anticipacionDias: parametros.anticipacionOrdenesDias,
            }}
          >
            <Form.Item name="nombre" label="Nombre del plan" rules={[{ required: true, min: 3 }]}>
              <Input placeholder="Preventivo PC" />
            </Form.Item>
            <Form.Item
              name="tipoEquipo"
              label="Tipo de equipo (viene del inventario)"
              rules={[{ required: true, message: 'Elige un tipo del inventario' }]}
            >
              <Select
                placeholder="Tipo de equipo"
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
              Se guarda con checklist base: limpieza, verificación y observaciones.
            </p>
            <Button type="primary" htmlType="submit" loading={creandoPlan} size="large">
              Crear plan
            </Button>
          </Form>
        ) : (
          <p className="aviso-db">Tu usuario no tiene permiso para crear planes. Pide a un administrador o técnico con preventivo.</p>
        )}
      </article>

      <div className="panel-rejilla">
        <article className="panel-tarjeta">
          <h2>Calendario</h2>
          <div className="calendario-mes" aria-label="Calendario del mes">
            {['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'].map((dia) => (
              <div key={dia} style={{ color: 'var(--text-muted)', fontSize: '0.75rem', padding: '0 6px' }}>
                {dia}
              </div>
            ))}
            {celdas.map((celda) => (
              <div key={celda.clave} className="calendario-dia">
                {celda.numero > 0 && <header>{celda.numero}</header>}
                {celda.items.map((item) => (
                  <Link
                    key={item.id}
                    className={`cal-${item.estado}`}
                    to={`/preventivo/ordenes/${item.id}`}
                    title={`${item.numero} · ${item.tipo}`}
                  >
                    {item.tipo}
                  </Link>
                ))}
              </div>
            ))}
          </div>
          <p style={{ marginTop: 12, fontSize: '0.85rem', color: 'var(--sis-texto-suave)' }}>
            {Object.values(ETIQUETA_ESTADO).slice(0, 5).join(' · ')}
          </p>
        </article>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <article className="panel-tarjeta">
            <h2>Planes</h2>
            <table className="tabla-sis">
              <thead>
                <tr>
                  <th>Plan</th>
                  <th>Tipo</th>
                  <th>Frecuencia</th>
                  <th>Anticip.</th>
                  <th>Equipos</th>
                </tr>
              </thead>
              <tbody>
                {planes.map((plan) => (
                  <tr key={plan.id}>
                    <td>{plan.nombre}</td>
                    <td>{plan.tipoEquipo}</td>
                    <td>{ETIQUETA_FREQ[plan.frecuencia] ?? plan.frecuencia}</td>
                    <td>{plan.anticipacionDias ?? parametros.anticipacionOrdenesDias} d</td>
                    <td>{plan.equiposCubiertos ?? 0}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {planes.length === 0 && (
              <p>
                Sin planes todavía. Usa el bloque <a href="#crear-plan">Crear plan</a> de arriba.
              </p>
            )}
          </article>

          <article className="panel-tarjeta">
            <div className="pagina-cabecera" style={{ marginBottom: 8 }}>
              <h2 style={{ margin: 0 }}>Inventario</h2>
              <Link to="/inventario">Administrar inventario</Link>
            </div>
            <table className="tabla-sis">
              <thead>
                <tr>
                  <th>Equipo</th>
                  <th>Tipo</th>
                  <th>Empresa</th>
                  <th>Sede</th>
                </tr>
              </thead>
              <tbody>
                {equipos.slice(0, 8).map((equipo) => (
                  <tr key={equipo.id}>
                    <td>
                      <Link to={`/preventivo/equipos/${equipo.id}`}>
                        {equipo.placa ?? equipo.serial ?? 'Sin placa'}
                      </Link>
                    </td>
                    <td>{equipo.tipo}</td>
                    <td>{equipo.empresa?.nombre ?? '—'}</td>
                    <td>{equipo.sede?.nombre ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {equipos.length === 0 && (
              <p>
                Sin equipos en inventario. Cárgalos en <Link to="/inventario">Inventario</Link> (manual o Excel) con el
                rol «Tipo de equipo (preventivo)».
              </p>
            )}
            {equipos.length > 8 && (
              <p style={{ color: 'var(--text-muted)', fontSize: 13 }}>
                Mostrando 8 de {equipos.length}. Ver todos en Inventario.
              </p>
            )}
          </article>
        </div>
      </div>
    </section>
  );
}
