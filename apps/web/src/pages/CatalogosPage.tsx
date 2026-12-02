import { Button, Form, Input, InputNumber, Select } from 'antd';
import { useEffect, useState } from 'react';
import { ConfigSubnav } from '../components/ConfigSubnav';
import { ErrorHttp, api } from '../api/http';
import { useAvisarEnVista } from '../ui/avisar';

type Categoria = { id: string; nombre: string };
type Prioridad = {
  id: string;
  codigo: string;
  nombre: string;
  version: number;
  primeraRespuestaValor: number;
  primeraRespuestaUnidad: string;
  solucionValor: number;
  solucionUnidad: string;
};
type Tipo = { id: string; nombre: string };
type Sede = { id: string; nombre: string };
type Area = { id: string; nombre: string };
type Sync = {
  creadas: string[];
  sinCambios: string[];
  conflictos: { nombre: string; codigoLocal: string | null; codigoRemoto: string }[];
};

const UNIDADES = ['MINUTOS', 'HORAS', 'DIAS_HABILES'].map((value) => ({
  value,
  label: value === 'DIAS_HABILES' ? 'Días hábiles' : value === 'HORAS' ? 'Horas' : 'Minutos',
}));

export function CatalogosPage() {
  const avisar = useAvisarEnVista();
  const [categorias, setCategorias] = useState<Categoria[]>([]);
  const [prioridades, setPrioridades] = useState<Prioridad[]>([]);
  const [tipos, setTipos] = useState<Tipo[]>([]);
  const [sedes, setSedes] = useState<Sede[]>([]);
  const [areas, setAreas] = useState<Area[]>([]);
  const [sync, setSync] = useState<Sync | null>(null);
  const [aviso, setAviso] = useState('');

  function cargar() {
    Promise.all([
      api<Categoria[]>('/api/catalogos/categorias'),
      api<Prioridad[]>('/api/catalogos/prioridades'),
      api<Tipo[]>('/api/catalogos/tipos-personal'),
      api<Sede[]>('/api/catalogos/sedes'),
      api<{ areas: Area[] }>('/api/auth/catalogo'),
    ])
      .then(([cats, pris, listaTipos, listaSedes, catalogo]) => {
        setCategorias(cats);
        setPrioridades(pris);
        setTipos(listaTipos);
        setSedes(listaSedes);
        setAreas(catalogo.areas);
      })
      .catch((error: unknown) => setAviso(error instanceof ErrorHttp ? error.message : 'No se cargaron los catálogos.'));
  }

  useEffect(() => {
    cargar();
  }, []);

  async function nuevaCategoria(valores: { nombre: string }) {
    try {
      await api('/api/catalogos/categorias', { method: 'POST', body: valores });
      avisar('Categoría agregada.');
      cargar();
    } catch (error) {
      avisar(error instanceof ErrorHttp ? error.message : 'No se pudo crear la categoría.');
    }
  }

  async function guardarAns(id: string, valores: Omit<Prioridad, 'id' | 'codigo' | 'nombre' | 'version'>) {
    try {
      await api(`/api/catalogos/prioridades/${id}`, { method: 'PATCH', body: valores });
      avisar('Tiempos ANS guardados (nueva versión).');
      cargar();
    } catch (error) {
      avisar(error instanceof ErrorHttp ? error.message : 'No se pudo guardar el ANS.');
    }
  }

  async function sincronizar() {
    try {
      const resultado = await api<Sync>('/api/catalogos/esculapio/sincronizar', { method: 'POST' });
      setSync(resultado);
      avisar('Sincronización de sedes completada.');
      cargar();
    } catch (error) {
      avisar(error instanceof ErrorHttp ? error.message : 'No se pudo sincronizar.');
    }
  }

  async function alta(valores: {
    nombre: string;
    celular: string;
    sedeId: string;
    areaId: string;
    tipoPersonalId: string;
  }) {
    try {
      const creado = await api<{ nombre: string }>('/api/usuarios/sin-correo', { method: 'POST', body: valores });
      avisar(`Quedó registrado ${creado.nombre}. Reportará por WhatsApp cuando el canal esté activo.`);
    } catch (error) {
      avisar(error instanceof ErrorHttp ? error.message : 'No se pudo registrar.');
    }
  }

  return (
    <section className="config-page">
      <ConfigSubnav actual="Catálogos y tiempos" />
      <div className="pagina-cabecera">
        <div>
          <h1>Catálogos</h1>
          <p>Categorías, tiempos de respuesta (ANS), sedes y alta de colaboradores sin correo.</p>
        </div>
      </div>
      {aviso && <p className="aviso-db">{aviso}</p>}

      <div className="detalle-dos">
        <article className="panel-tarjeta">
          <div className="panel-titulo">
            <h2>Categorías</h2>
            <span className="chip-suave">{categorias.length}</span>
          </div>
          <ul className="config-lista-chips">
            {categorias.map((item) => (
              <li key={item.id}>
                <span className="chip">{item.nombre}</span>
              </li>
            ))}
            {categorias.length === 0 && <li className="config-lista-vacia">Aún no hay categorías.</li>}
          </ul>
          <Form className="config-form-inline" layout="inline" onFinish={(valores) => void nuevaCategoria(valores)}>
            <Form.Item name="nombre" rules={[{ required: true, message: 'Escribe el nombre' }]}>
              <Input placeholder="Nueva categoría" aria-label="Nueva categoría" />
            </Form.Item>
            <Button type="primary" htmlType="submit">
              Agregar
            </Button>
          </Form>
        </article>

        <article className="panel-tarjeta">
          <div className="panel-titulo">
            <h2>Sedes desde Esculapio</h2>
          </div>
          <p>Hoy es una simulación. Las APIs de PostgreSQL de Esculapio todavía no existen.</p>
          <div className="config-acciones">
            <Button onClick={() => void sincronizar()}>Sincronizar sedes de ejemplo</Button>
          </div>
          {sync && (
            <div className="config-sync-resultado">
              <p>
                <strong>Creadas:</strong> {sync.creadas.join(', ') || 'ninguna'}
              </p>
              <p>
                <strong>Sin cambios:</strong> {sync.sinCambios.join(', ') || 'ninguna'}
              </p>
              <p>
                <strong>Conflictos:</strong>{' '}
                {sync.conflictos.map((item) => `${item.nombre} (${item.codigoRemoto} vs ${item.codigoLocal})`).join(', ') ||
                  'ninguno'}
              </p>
            </div>
          )}
        </article>
      </div>

      <article className="panel-tarjeta">
        <div className="panel-titulo">
          <h2>Tiempos de respuesta (ANS)</h2>
          <span className="chip-suave">{prioridades.length} prioridades</span>
        </div>
        <p>Cada guardado crea una nueva versión auditable de la prioridad.</p>
        <div className="config-ans-lista">
          {prioridades.map((prioridad) => (
            <Form
              key={prioridad.id}
              className="config-ans-fila"
              layout="inline"
              initialValues={prioridad}
              onFinish={(valores) => void guardarAns(prioridad.id, valores)}
            >
              <div className="config-ans-nombre">
                <strong>{prioridad.nombre}</strong>
                <small>v{prioridad.version}</small>
              </div>
              <Form.Item name="primeraRespuestaValor" label="1.ª respuesta">
                <InputNumber min={1} aria-label={`Primera respuesta ${prioridad.nombre}`} />
              </Form.Item>
              <Form.Item name="primeraRespuestaUnidad">
                <Select style={{ width: 140 }} options={UNIDADES} />
              </Form.Item>
              <Form.Item name="solucionValor" label="Solución">
                <InputNumber min={1} aria-label={`Solución ${prioridad.nombre}`} />
              </Form.Item>
              <Form.Item name="solucionUnidad">
                <Select style={{ width: 140 }} options={UNIDADES} />
              </Form.Item>
              <Button type="primary" htmlType="submit">
                Guardar versión
              </Button>
            </Form>
          ))}
          {prioridades.length === 0 && <p>No hay prioridades cargadas.</p>}
        </div>
      </article>

      <article className="panel-tarjeta">
        <div className="panel-titulo">
          <h2>Colaborador sin correo</h2>
        </div>
        <p>Útil para personal que reporta solo por WhatsApp cuando el canal esté activo.</p>
        <Form className="config-form-grid" layout="vertical" onFinish={(valores) => void alta(valores)}>
          <Form.Item name="nombre" label="Nombre" rules={[{ required: true, message: 'Escribe el nombre' }]}>
            <Input />
          </Form.Item>
          <Form.Item name="celular" label="Celular" rules={[{ required: true, message: 'Escribe el celular' }]}>
            <Input />
          </Form.Item>
          <Form.Item name="sedeId" label="Sede" rules={[{ required: true, message: 'Elige la sede' }]}>
            <Select options={sedes.map((item) => ({ value: item.id, label: item.nombre }))} />
          </Form.Item>
          <Form.Item name="areaId" label="Área" rules={[{ required: true, message: 'Elige el área' }]}>
            <Select options={areas.map((item) => ({ value: item.id, label: item.nombre }))} />
          </Form.Item>
          <Form.Item name="tipoPersonalId" label="Tipo de personal" rules={[{ required: true, message: 'Elige el tipo' }]}>
            <Select options={tipos.map((item) => ({ value: item.id, label: item.nombre }))} />
          </Form.Item>
          <div className="config-acciones">
            <Button type="primary" htmlType="submit">
              Registrar
            </Button>
          </div>
        </Form>
      </article>
    </section>
  );
}
