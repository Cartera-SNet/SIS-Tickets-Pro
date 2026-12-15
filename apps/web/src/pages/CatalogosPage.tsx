import { Button, Form, Input, InputNumber, Select } from 'antd';
import { useEffect, useState } from 'react';
import { useAlerta } from '../ui/alerta';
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
type Sede = { id: string; nombre: string; logoArchivo?: string | null };
type Area = { id: string; nombre: string; sede?: { id: string; nombre: string } | null };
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
  const alertar = useAlerta();

  function cargar() {
    Promise.all([
      api<Categoria[]>('/api/catalogos/categorias'),
      api<Prioridad[]>('/api/catalogos/prioridades'),
      api<Tipo[]>('/api/catalogos/tipos-personal'),
      api<Sede[]>('/api/catalogos/sedes'),
      api<Area[]>('/api/catalogos/areas'),
    ])
      .then(([cats, pris, listaTipos, listaSedes, listaAreas]) => {
        setCategorias(cats);
        setPrioridades(pris);
        setTipos(listaTipos);
        setSedes(listaSedes);
        setAreas(listaAreas);
      })
      .catch((error: unknown) => alertar(error instanceof ErrorHttp ? error.message : 'No se cargaron los catálogos.'));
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

  async function crearArea(valores: { nombre: string; sedeId?: string }) {
    try {
      await api('/api/catalogos/areas', { method: 'POST', body: valores });
      alertar('Área agregada.', 'success');
      cargar();
    } catch (error) {
      alertar(error instanceof ErrorHttp ? error.message : 'No se pudo crear el área.', 'error');
    }
  }

  async function eliminarArea(id: string) {
    try {
      await api(`/api/catalogos/areas/${id}`, { method: 'DELETE' });
      alertar('Área eliminada.', 'success');
      cargar();
    } catch (error) {
      alertar(error instanceof ErrorHttp ? error.message : 'No se pudo eliminar el área.', 'error');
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

  async function subirLogo(sedeId: string, archivo: File | undefined) {
    if (!archivo) return;
    const cuerpo = new FormData();
    cuerpo.append('archivo', archivo, archivo.name);
    const csrf = document.cookie.match(/(?:^|; )sis_csrf=([^;]*)/)?.[1];
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (csrf) headers['x-csrf-token'] = decodeURIComponent(csrf);
    try {
      const respuesta = await fetch(`/api/catalogos/sedes/${sedeId}/logo`, {
        method: 'POST',
        credentials: 'include',
        headers,
        body: cuerpo,
      });
      const json = (await respuesta.json()) as { error?: { message?: string } };
      if (!respuesta.ok) {
        throw new Error(json.error?.message ?? 'No se pudo guardar el logo.');
      }
      alertar('Logo de empresa actualizado.', 'success');
      cargar();
    } catch (error) {
      alertar(error instanceof Error ? error.message : 'No se pudo guardar el logo.', 'error');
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
                {sync.conflictos
                  .map((item) => `${item.nombre} (${item.codigoRemoto} vs ${item.codigoLocal})`)
                  .join(', ') || 'ninguno'}
              </p>
            </div>
          )}
        </article>
      </div>

      <article className="panel-tarjeta" style={{ marginBottom: 16 }}>
        <div className="panel-titulo">
          <h2>Logos de empresa</h2>
          <span className="chip-suave">{sedes.length} sedes</span>
        </div>
        <p>
          Sube el logo que aparece en el PDF del acta. Formatos PNG, JPG o WEBP (máx. 2 MB). Si no hay logo, se usa el
          de SIS.
        </p>
        {sedes.length === 0 ? (
          <p className="vacio-suave">Aún no hay sedes/empresas en el catálogo.</p>
        ) : (
          <table className="tabla-sis">
            <thead>
              <tr>
                <th>Empresa / sede</th>
                <th>Logo</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {sedes.map((sede) => (
                <tr key={sede.id}>
                  <td>{sede.nombre}</td>
                  <td>
                    {sede.logoArchivo ? (
                      <img
                        src={`/api/catalogos/sedes/${sede.id}/logo`}
                        alt={`Logo ${sede.nombre}`}
                        style={{ maxHeight: 40, maxWidth: 120, objectFit: 'contain' }}
                      />
                    ) : (
                      <span className="chip-suave">Sin logo</span>
                    )}
                  </td>
                  <td style={{ textAlign: 'right' }}>
                    <label className="boton-archivo-compacto">
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        hidden
                        onChange={(evento) => {
                          const archivo = evento.target.files?.[0];
                          void subirLogo(sede.id, archivo);
                          evento.target.value = '';
                        }}
                      />
                      <Button size="small">{sede.logoArchivo ? 'Cambiar' : 'Subir logo'}</Button>
                    </label>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </article>

      <article className="panel-tarjeta" style={{ marginBottom: 16 }}>
        <div className="panel-titulo">
          <h2>Áreas</h2>
          <span className="chip-suave">{areas.length} áreas</span>
        </div>
        <p>Agrega las áreas que aparecen al crear tickets. Si no eliges sede, el área queda disponible para todas.</p>
        <Form
          layout="inline"
          onFinish={(valores) => void crearArea(valores)}
          style={{ gap: 8, marginBottom: 14, flexWrap: 'wrap' }}
        >
          <Form.Item name="nombre" rules={[{ required: true, min: 2, message: 'Escribe el nombre del área' }]}>
            <Input placeholder="Nombre del área (ej. Urgencias, Farmacia, Sistemas)" style={{ minWidth: 260 }} />
          </Form.Item>
          <Form.Item name="sedeId">
            <Select
              allowClear
              placeholder="Todas las sedes (opcional)"
              style={{ minWidth: 220 }}
              options={sedes.map((item) => ({ value: item.id, label: item.nombre }))}
            />
          </Form.Item>
          <Button type="primary" htmlType="submit">
            Agregar área
          </Button>
        </Form>
        {areas.length > 0 && (
          <table className="tabla-sis">
            <thead>
              <tr>
                <th>Área</th>
                <th>Sede</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {areas.map((area) => (
                <tr key={area.id}>
                  <td>{area.nombre}</td>
                  <td>{area.sede?.nombre ?? 'Todas las sedes'}</td>
                  <td style={{ textAlign: 'right' }}>
                    <Button size="small" danger onClick={() => void eliminarArea(area.id)}>
                      Quitar
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </article>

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
          {prioridades.length === 0 && <p className="vacio-suave">No hay prioridades cargadas.</p>}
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
          <Form.Item
            name="tipoPersonalId"
            label="Tipo de personal"
            rules={[{ required: true, message: 'Elige el tipo' }]}
          >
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
