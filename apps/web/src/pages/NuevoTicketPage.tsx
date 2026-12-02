import { Button, Form, Input, Select } from 'antd';
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { subirEvidenciaBase64 } from '../api/evidencias';
import { ErrorHttp, api } from '../api/http';
import { useAvisarEnVista } from '../ui/avisar';

type Subcategoria = { id: string; nombre: string; categoriaId: string; categoriaNombre: string };
type Categoria = { id: string; nombre: string; subcategorias: { id: string; nombre: string }[] };
type Sede = { id: string; nombre: string; ubicaciones: { id: string; nombre: string; piso: string | null }[] };
type Equipo = { id: string; placa: string | null; tipo: string };

const CATEGORIAS_OCULTAS = new Set(['cuentas']);

function textoEquipo(nombre?: string | null, serial?: string | null) {
  const partes = [nombre?.trim(), serial?.trim() ? `Serial: ${serial.trim()}` : ''].filter(Boolean);
  return partes.join(' · ');
}

export function NuevoTicketPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [form] = Form.useForm();
  const avisarEnVista = useAvisarEnVista();
  const [tipos, setTipos] = useState<Subcategoria[]>([]);
  const [sedes, setSedes] = useState<Sede[]>([]);
  const [equipos, setEquipos] = useState<Equipo[]>([]);
  const [tipoId, setTipoId] = useState<string>();
  const [evidencias, setEvidencias] = useState<File[]>([]);
  const [aviso, setAviso] = useState('');
  const [enviando, setEnviando] = useState(false);

  useEffect(() => {
    Promise.all([
      api<Categoria[]>('/api/catalogos/categorias'),
      api<Sede[]>('/api/catalogos/sedes'),
      api<Equipo[]>('/api/catalogos/equipos'),
    ])
      .then(([cats, listaSedes, listaEquipos]) => {
        const planos = cats
          .filter((categoria) => !CATEGORIAS_OCULTAS.has(categoria.nombre.trim().toLowerCase()))
          .flatMap((categoria) =>
            (categoria.subcategorias ?? []).map((sub) => ({
              id: sub.id,
              nombre: sub.nombre,
              categoriaId: categoria.id,
              categoriaNombre: categoria.nombre,
            })),
          );
        setTipos(planos);
        setSedes(listaSedes);
        setEquipos(listaEquipos);
      })
      .catch((error: unknown) => setAviso(error instanceof ErrorHttp ? error.message : 'No se cargaron los catálogos.'));
  }, []);

  useEffect(() => {
    const equipo = params.get('equipo')?.trim() || '';
    const serial = params.get('serial')?.trim() || '';
    if (!equipo && !serial) {
      return;
    }
    form.setFieldsValue({
      equipoNombre: equipo,
      equipoSerial: serial,
      equipoTexto: textoEquipo(equipo, serial),
    });
  }, [params, form]);

  const tipoActivo = useMemo(() => tipos.find((item) => item.id === tipoId) ?? null, [tipos, tipoId]);

  const ubicaciones = sedes.flatMap((sede) =>
    sede.ubicaciones.map((ubicacion) => ({
      id: ubicacion.id,
      etiqueta: ubicacion.piso
        ? `${sede.nombre} · ${ubicacion.nombre} · piso ${ubicacion.piso}`
        : `${sede.nombre} · ${ubicacion.nombre}`,
    })),
  );

  function sincronizarEquipoDesdeTexto(valor: string) {
    const serialMatch = valor.match(/Serial:\s*(.+)$/i);
    if (serialMatch) {
      const serial = serialMatch[1].trim();
      const nombre = valor.slice(0, serialMatch.index).replace(/[·|]\s*$/, '').trim();
      form.setFieldsValue({ equipoNombre: nombre, equipoSerial: serial });
      return;
    }
    form.setFieldsValue({ equipoNombre: valor.trim(), equipoSerial: form.getFieldValue('equipoSerial') });
  }

  async function enviar(valores: {
    descripcion: string;
    ubicacionId: string;
    equipoId?: string;
    equipoNombre?: string;
    equipoSerial?: string;
    equipoTexto?: string;
  }) {
    if (!tipoActivo) {
      avisarEnVista('Elige con qué se relaciona lo que está pasando.', 'tipo-incidencia');
      return;
    }
    setEnviando(true);
    try {
      const creado = await api<{ id: string; numero: string; prioridad: string }>('/api/tickets', {
        method: 'POST',
        body: {
          categoriaId: tipoActivo.categoriaId,
          subcategoriaIds: [tipoActivo.id],
          titulo: tipoActivo.nombre.slice(0, 120),
          descripcion: valores.descripcion,
          ubicacionId: valores.ubicacionId,
          equipoId: valores.equipoId || undefined,
          equipoNombre: valores.equipoNombre?.trim() || undefined,
          equipoSerial: valores.equipoSerial?.trim() || undefined,
        },
      });
      for (const archivo of evidencias) {
        try {
          await subirEvidenciaBase64(creado.id, archivo);
        } catch (error) {
          setAviso(
            error instanceof ErrorHttp
              ? `${error.message} El caso ${creado.numero} quedó creado; completa las evidencias en el detalle.`
              : `El caso ${creado.numero} se creó, pero no se pudo subir ${archivo.name}. Súbelo en Evidencias.`,
          );
          navigate(`/tickets/${creado.id}`);
          return;
        }
      }
      navigate(`/tickets/${creado.id}`);
    } catch (error) {
      setAviso(error instanceof ErrorHttp ? error.message : 'No se pudo crear el caso.');
    } finally {
      setEnviando(false);
    }
  }

  return (
    <section>
      <div className="pagina-cabecera">
        <div>
          <h1>Nuevo ticket</h1>
          <p>Describe qué está pasando y elige el tipo de incidencia relacionado (equipo, red, impresión u ofimática).</p>
        </div>
      </div>
      {aviso && <p className="aviso-db">{aviso}</p>}

      <Form
        className="panel-tarjeta"
        layout="vertical"
        form={form}
        onFinish={(valores) => void enviar(valores)}
        onFinishFailed={() => avisarEnVista('Completa los campos obligatorios del formulario.')}
      >
        <Form.Item
          name="descripcion"
          label="Qué está pasando"
          rules={[{ required: true, min: 8, message: 'Cuéntanos un poco más' }]}
        >
          <Input.TextArea rows={4} placeholder="Describe el problema o la solicitud…" />
        </Form.Item>

        <Form.Item
          label="Se relaciona con"
          required
          help={tipoActivo ? `Área: ${tipoActivo.categoriaNombre}` : 'Elige el tipo que mejor describe el caso'}
        >
          <Select
            id="tipo-incidencia"
            showSearch
            optionFilterProp="label"
            placeholder="Tipo de incidencia o solicitud"
            value={tipoId}
            onChange={setTipoId}
            options={tipos.map((item) => ({
              value: item.id,
              label: `${item.categoriaNombre} · ${item.nombre}`,
            }))}
          />
        </Form.Item>

        <Form.Item name="ubicacionId" label="Dónde está" rules={[{ required: true, message: 'Elige la ubicación' }]}>
          <Select
            options={ubicaciones.map((item) => ({ value: item.id, label: item.etiqueta }))}
            placeholder="Sede · ubicación"
          />
        </Form.Item>

        <Form.Item name="equipoTexto" label="Equipo (nombre y serial)">
          <Input
            placeholder="Nombre del equipo · Serial: …"
            onChange={(evento) => sincronizarEquipoDesdeTexto(evento.target.value)}
          />
        </Form.Item>
        <Form.Item name="equipoNombre" hidden>
          <Input />
        </Form.Item>
        <Form.Item name="equipoSerial" hidden>
          <Input />
        </Form.Item>

        <div className="equipo-script-ayuda">
          <a href="/scripts/obtener-equipo-sis.ps1" download>
            Obtener datos del equipo
          </a>
          <span>
            Descarga el script de Windows y ábrelo para precargar nombre y serial.{' '}
            <Link to="/manual">Ver instrucciones</Link>
          </span>
        </div>

        <Form.Item name="equipoId" label="Equipo del inventario, si aplica">
          <Select
            allowClear
            options={equipos.map((item) => ({ value: item.id, label: item.placa ?? item.tipo }))}
            placeholder="Opcional"
          />
        </Form.Item>

        <div className="evidencias-alta">
          <label className="boton-archivo">
            Adjuntar evidencia
            <input
              type="file"
              accept=".png,.jpg,.jpeg,.pdf,.txt,.webp"
              multiple
              aria-label="Evidencias del caso"
              onChange={(evento) => {
                const nuevos = Array.from(evento.target.files ?? []);
                if (nuevos.length) {
                  setEvidencias((actual) => [...actual, ...nuevos].slice(0, 5));
                }
                evento.target.value = '';
              }}
            />
          </label>
          <p>Fotos, capturas o PDF (hasta 5 archivos, 5 MB c/u). También podrás agregarlas después en el caso.</p>
          {evidencias.length > 0 && (
            <ul className="evidencias-alta-lista">
              {evidencias.map((archivo, indice) => (
                <li key={`${archivo.name}-${indice}`}>
                  <span>
                    {archivo.name} · {Math.max(1, Math.round(archivo.size / 1024))} KB
                  </span>
                  <button type="button" onClick={() => setEvidencias((actual) => actual.filter((_, i) => i !== indice))}>
                    Quitar
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <Button type="primary" htmlType="submit" loading={enviando} disabled={enviando}>
          Enviar caso
        </Button>
      </Form>
    </section>
  );
}
