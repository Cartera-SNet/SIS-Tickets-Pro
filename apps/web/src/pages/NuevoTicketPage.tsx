import { Button, Form, Input, Select } from 'antd';
import { useEffect, useState } from 'react';
import { useAlerta } from '../ui/alerta';
import { useNavigate, useOutletContext } from 'react-router-dom';
import { subirEvidenciaBase64 } from '../api/evidencias';
import { ErrorHttp, type Sesion, api } from '../api/http';
import { capturarEquipoLocal } from '../lib/capturar-equipo';
import { useAvisarEnVista } from '../ui/avisar';

type Sede = { id: string; nombre: string; ubicaciones: { id: string; nombre: string; piso: string | null }[] };

export function NuevoTicketPage() {
  const sesion = useOutletContext<Sesion | null>();
  const navigate = useNavigate();
  const [form] = Form.useForm();
  const avisarEnVista = useAvisarEnVista();
  const [sedes, setSedes] = useState<Sede[]>([]);
  const [evidencias, setEvidencias] = useState<File[]>([]);
  const alertar = useAlerta();
  const [enviando, setEnviando] = useState(false);

  useEffect(() => {
    api<Sede[]>('/api/catalogos/sedes')
      .then(setSedes)
      .catch((error: unknown) => alertar(error instanceof ErrorHttp ? error.message : 'No se cargaron las sedes.'));
  }, [alertar]);

  const sedePropia = sesion?.sedeId ? sedes.find((item) => item.id === sesion.sedeId) : undefined;
  const sedesVisibles = sedePropia && sedePropia.ubicaciones.length > 0 ? [sedePropia] : sedes;

  const ubicaciones = sedesVisibles.flatMap((sede) =>
    sede.ubicaciones.map((ubicacion) => ({
      id: ubicacion.id,
      etiqueta: sedePropia
        ? ubicacion.piso
          ? `${ubicacion.nombre} · piso ${ubicacion.piso}`
          : ubicacion.nombre
        : ubicacion.piso
          ? `${sede.nombre} · ${ubicacion.nombre} · piso ${ubicacion.piso}`
          : `${sede.nombre} · ${ubicacion.nombre}`,
    })),
  );

  useEffect(() => {
    if (ubicaciones.length === 1 && !form.getFieldValue('ubicacionId')) {
      form.setFieldValue('ubicacionId', ubicaciones[0].id);
    }
  }, [ubicaciones, form]);

  async function enviar(valores: { descripcion: string; ubicacionId: string }) {
    setEnviando(true);
    try {
      // Captura silenciosa para el equipo de soporte (N2/N3); el solicitante no diligencia estos datos.
      const local = await capturarEquipoLocal();
      const creado = await api<{ id: string; numero: string; prioridad: string }>('/api/tickets', {
        method: 'POST',
        body: {
          descripcion: valores.descripcion,
          ubicacionId: valores.ubicacionId,
          equipoNombre: local?.nombre || undefined,
          equipoSerial: local?.serial || undefined,
          titulo: valores.descripcion.trim().slice(0, 120),
        },
      });
      for (const archivo of evidencias) {
        try {
          await subirEvidenciaBase64(creado.id, archivo);
        } catch (error) {
          alertar(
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
      alertar(error instanceof ErrorHttp ? error.message : 'No se pudo crear el caso.');
    } finally {
      setEnviando(false);
    }
  }

  return (
    <section>
      <div className="pagina-cabecera">
        <div>
          <h1>Nuevo ticket</h1>
          <p>Describe qué está pasando y dónde estás. Los datos del equipo los gestiona el soporte N2/N3.</p>
        </div>
      </div>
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
          name="ubicacionId"
          label={sedePropia ? `Área / ubicación (${sedePropia.nombre})` : 'Área / ubicación'}
          rules={[{ required: true, message: 'Elige el área o ubicación' }]}
        >
          <Select
            options={ubicaciones.map((item) => ({ value: item.id, label: item.etiqueta }))}
            placeholder={sedePropia ? 'Elige el área o ubicación' : 'Sede · área / ubicación'}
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
