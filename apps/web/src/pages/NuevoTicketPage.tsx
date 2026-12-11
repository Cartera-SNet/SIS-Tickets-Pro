import { PaperClipOutlined } from '@ant-design/icons';
import { Button, Form, Input, Select } from 'antd';
import { useEffect, useState } from 'react';
import { useNavigate, useOutletContext } from 'react-router-dom';
import { subirEvidenciaBase64 } from '../api/evidencias';
import { ErrorHttp, type Sesion, api } from '../api/http';
import { capturarEquipoLocal } from '../lib/capturar-equipo';
import { useAlerta } from '../ui/alerta';
import { useAvisarEnVista } from '../ui/avisar';
import { ListaArchivosElegidos, MAX_ARCHIVOS, ZonaArchivos } from '../ui/ZonaArchivos';

type Area = { id: string; nombre: string; sede?: { id: string; nombre: string } | null };

export function NuevoTicketPage() {
  const sesion = useOutletContext<Sesion | null>();
  const navigate = useNavigate();
  const [form] = Form.useForm();
  const avisarEnVista = useAvisarEnVista();
  const [areas, setAreas] = useState<Area[]>([]);
  const [evidencias, setEvidencias] = useState<File[]>([]);
  const alertar = useAlerta();
  const [enviando, setEnviando] = useState(false);

  useEffect(() => {
    const qs = sesion?.sedeId ? `?sedeId=${encodeURIComponent(sesion.sedeId)}` : '';
    api<Area[]>(`/api/catalogos/areas${qs}`)
      .then(setAreas)
      .catch((error: unknown) => alertar(error instanceof ErrorHttp ? error.message : 'No se cargaron las áreas.'));
  }, [sesion?.sedeId, alertar]);

  async function enviar(valores: { descripcion: string; areaId?: string }) {
    setEnviando(true);
    try {
      // Captura silenciosa para el equipo de soporte (N2/N3); el solicitante no diligencia estos datos.
      const local = await capturarEquipoLocal();
      const creado = await api<{ id: string; numero: string; prioridad: string }>('/api/tickets', {
        method: 'POST',
        body: {
          descripcion: valores.descripcion,
          areaId: valores.areaId || undefined,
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
          <p>
            Describe qué está pasando y elige tu área.
            {sesion?.sedeNombre ? (
              <>
                {' '}
                Sede capturada: <strong>{sesion.sedeNombre}</strong>.
              </>
            ) : null}
          </p>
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
          name="areaId"
          label="Área"
          rules={areas.length > 0 ? [{ required: true, message: 'Elige el área' }] : undefined}
        >
          <Select
            allowClear={areas.length === 0}
            options={areas.map((item) => ({ value: item.id, label: item.nombre }))}
            placeholder={
              areas.length > 0
                ? 'Elige tu área'
                : 'Área (opcional)'
            }
          />
        </Form.Item>

        <div className="evidencias-alta">
          <div className="campo-titulo">
            <PaperClipOutlined />
            <strong>Adjuntar evidencias</strong>
            <span className="etiqueta-opcional">Opcional</span>
          </div>
          <ZonaArchivos
            ocupado={enviando}
            cupo={MAX_ARCHIVOS - evidencias.length}
            alElegir={(nuevos) => setEvidencias((actual) => [...actual, ...nuevos].slice(0, MAX_ARCHIVOS))}
          />
          <ListaArchivosElegidos
            archivos={evidencias}
            alQuitar={(indice) => setEvidencias((actual) => actual.filter((_, i) => i !== indice))}
          />
        </div>

        <Button type="primary" htmlType="submit" loading={enviando} block>
          Enviar caso
        </Button>
      </Form>
    </section>
  );
}
