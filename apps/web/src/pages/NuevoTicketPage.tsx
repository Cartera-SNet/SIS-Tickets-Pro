import { Button, Form, Input, Select } from 'antd';
import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { subirEvidenciaBase64 } from '../api/evidencias';
import { ErrorHttp, api } from '../api/http';
import { capturarEquipoLocal } from '../lib/capturar-equipo';
import { useAvisarEnVista } from '../ui/avisar';

type Sede = { id: string; nombre: string; ubicaciones: { id: string; nombre: string; piso: string | null }[] };
type Equipo = { id: string; placa: string | null; tipo: string };

function textoEquipo(nombre?: string | null, serial?: string | null) {
  const partes = [nombre?.trim(), serial?.trim() ? `Serial: ${serial.trim()}` : ''].filter(Boolean);
  return partes.join(' · ');
}

export function NuevoTicketPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [form] = Form.useForm();
  const avisarEnVista = useAvisarEnVista();
  const [sedes, setSedes] = useState<Sede[]>([]);
  const [equipos, setEquipos] = useState<Equipo[]>([]);
  const [evidencias, setEvidencias] = useState<File[]>([]);
  const [aviso, setAviso] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [detectandoEquipo, setDetectandoEquipo] = useState(true);
  const [equipoOrigen, setEquipoOrigen] = useState<'url' | 'agente' | 'vacio'>('vacio');

  useEffect(() => {
    Promise.all([api<Sede[]>('/api/catalogos/sedes'), api<Equipo[]>('/api/catalogos/equipos')])
      .then(([listaSedes, listaEquipos]) => {
        setSedes(listaSedes);
        setEquipos(listaEquipos);
      })
      .catch((error: unknown) => setAviso(error instanceof ErrorHttp ? error.message : 'No se cargaron los catálogos.'));
  }, []);

  useEffect(() => {
    let cancelado = false;
    async function precargarEquipo() {
      setDetectandoEquipo(true);
      const desdeUrl = {
        nombre: params.get('equipo')?.trim() || '',
        serial: params.get('serial')?.trim() || '',
      };
      if (desdeUrl.nombre || desdeUrl.serial) {
        if (!cancelado) {
          form.setFieldsValue({
            equipoNombre: desdeUrl.nombre,
            equipoSerial: desdeUrl.serial,
            equipoTexto: textoEquipo(desdeUrl.nombre, desdeUrl.serial),
          });
          setEquipoOrigen('url');
          setDetectandoEquipo(false);
        }
        return;
      }
      const local = await capturarEquipoLocal();
      if (cancelado) {
        return;
      }
      if (local?.nombre || local?.serial) {
        form.setFieldsValue({
          equipoNombre: local.nombre,
          equipoSerial: local.serial,
          equipoTexto: textoEquipo(local.nombre, local.serial),
        });
        setEquipoOrigen('agente');
      } else {
        setEquipoOrigen('vacio');
      }
      setDetectandoEquipo(false);
    }
    void precargarEquipo();
    return () => {
      cancelado = true;
    };
  }, [params, form]);

  const ubicaciones = sedes.flatMap((sede) =>
    sede.ubicaciones.map((ubicacion) => ({
      id: ubicacion.id,
      etiqueta: ubicacion.piso
        ? `${sede.nombre} · ${ubicacion.nombre} · piso ${ubicacion.piso}`
        : `${sede.nombre} · ${ubicacion.nombre}`,
    })),
  );

  async function enviar(valores: {
    descripcion: string;
    ubicacionId: string;
    equipoId?: string;
    equipoNombre?: string;
    equipoSerial?: string;
  }) {
    setEnviando(true);
    try {
      let equipoNombre = valores.equipoNombre?.trim() || '';
      let equipoSerial = valores.equipoSerial?.trim() || '';
      if (!equipoNombre && !equipoSerial) {
        const local = await capturarEquipoLocal();
        if (local?.nombre || local?.serial) {
          equipoNombre = local.nombre;
          equipoSerial = local.serial;
          form.setFieldsValue({
            equipoNombre,
            equipoSerial,
            equipoTexto: textoEquipo(equipoNombre, equipoSerial),
          });
          setEquipoOrigen('agente');
        }
      }
      const creado = await api<{ id: string; numero: string; prioridad: string }>('/api/tickets', {
        method: 'POST',
        body: {
          descripcion: valores.descripcion,
          ubicacionId: valores.ubicacionId,
          equipoId: valores.equipoId || undefined,
          equipoNombre: equipoNombre || undefined,
          equipoSerial: equipoSerial || undefined,
          titulo: valores.descripcion.trim().slice(0, 120),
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
          <p>Describe qué está pasando. El nombre y serial del equipo se capturan automáticamente.</p>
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

        <Form.Item name="ubicacionId" label="Dónde está" rules={[{ required: true, message: 'Elige la ubicación' }]}>
          <Select
            options={ubicaciones.map((item) => ({ value: item.id, label: item.etiqueta }))}
            placeholder="Sede · ubicación"
          />
        </Form.Item>

        <Form.Item
          name="equipoTexto"
          label="Equipo (nombre y serial)"
          help={
            detectandoEquipo
              ? 'Detectando equipo…'
              : equipoOrigen === 'vacio'
                ? 'No se detectó el equipo. Ejecuta el script de Windows o instala el agente local.'
                : equipoOrigen === 'agente'
                  ? 'Detectado por el agente local de este equipo.'
                  : 'Precargado desde el script de captura.'
          }
        >
          <Input readOnly placeholder="Se completa automáticamente al detectar el equipo" />
        </Form.Item>
        <Form.Item name="equipoNombre" hidden>
          <Input />
        </Form.Item>
        <Form.Item name="equipoSerial" hidden>
          <Input />
        </Form.Item>

        <div className="equipo-script-ayuda">
          <a href="/scripts/obtener-equipo-sis.ps1" download>
            Capturar equipo ahora
          </a>
          <span>
            ·{' '}
            <a href="/scripts/instalar-agente-equipo-sis.ps1" download>
              Instalar agente local
            </a>{' '}
            (detecta nombre y serial al abrir Nuevo ticket). <Link to="/manual">Ver instrucciones</Link>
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
