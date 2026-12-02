import { Button, Form, Input, InputNumber } from 'antd';
import { useEffect, useState } from 'react';
import { ConfigSubnav } from '../components/ConfigSubnav';
import { ErrorHttp, api } from '../api/http';
import { useAvisarEnVista } from '../ui/avisar';

type Agente = {
  umbral: number;
  intentosGuiados: number;
  reglasPrivacidad: string;
  topeDiario: number;
  topeMensual: number;
};

type Integracion = {
  whatsappModo: string;
  secretoConfigurado: boolean;
  tokenVerificacionConfigurado: boolean;
  origen: string;
};

export function AgenteConfigPage() {
  const avisar = useAvisarEnVista();
  const [aviso, setAviso] = useState('');
  const [inicial, setInicial] = useState<Agente | null>(null);
  const [integracion, setIntegracion] = useState<Integracion | null>(null);
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    api<Agente>('/api/configuracion/agente')
      .then(setInicial)
      .catch((error: unknown) => setAviso(error instanceof ErrorHttp ? error.message : 'No se cargó el agente.'));
    api<Integracion>('/api/configuracion/integraciones')
      .then(setIntegracion)
      .catch(() => setIntegracion(null));
  }, []);

  async function guardar(valores: Agente) {
    setGuardando(true);
    try {
      await api('/api/configuracion/agente', { method: 'PATCH', body: valores });
      avisar('Parámetros guardados. El cambio quedó en la auditoría.');
    } catch (error) {
      avisar(error instanceof ErrorHttp ? error.message : 'No se guardó.');
    } finally {
      setGuardando(false);
    }
  }

  return (
    <section className="config-page">
      <ConfigSubnav actual="Agente IA" />
      <div className="pagina-cabecera">
        <div>
          <h1>Agente IA y WhatsApp</h1>
          <p>Los tokens de Meta no se guardan aquí. Viven en variables de entorno del servidor.</p>
        </div>
      </div>
      {aviso && <p className="aviso-db">{aviso}</p>}

      {integracion && (
        <article className="panel-tarjeta">
          <div className="panel-titulo">
            <h2>Estado de integración</h2>
          </div>
          <div className="config-estado-rejilla">
            <div className="dato-fila">
              <span>WhatsApp</span>
              <span className="chip chip-info">{integracion.whatsappModo}</span>
            </div>
            <div className="dato-fila">
              <span>Secreto</span>
              <span className={integracion.secretoConfigurado ? 'chip chip-ok' : 'chip chip-aviso'}>
                {integracion.secretoConfigurado ? 'Presente' : 'Ausente'}
              </span>
            </div>
            <div className="dato-fila">
              <span>Token verificación</span>
              <span className={integracion.tokenVerificacionConfigurado ? 'chip chip-ok' : 'chip chip-aviso'}>
                {integracion.tokenVerificacionConfigurado ? 'Presente' : 'Ausente'}
              </span>
            </div>
            <div className="dato-fila">
              <span>Origen</span>
              <span>{integracion.origen}</span>
            </div>
          </div>
        </article>
      )}

      {inicial && (
        <article className="panel-tarjeta">
          <div className="panel-titulo">
            <h2>Parámetros del agente</h2>
          </div>
          <Form
            className="config-form-grid"
            layout="vertical"
            initialValues={inicial}
            onFinish={(valores) => void guardar(valores)}
          >
            <Form.Item name="umbral" label="Umbral de confianza" rules={[{ required: true }]}>
              <InputNumber min={0.1} max={0.99} step={0.05} style={{ width: '100%' }} />
            </Form.Item>
            <Form.Item name="intentosGuiados" label="Intentos guiados" rules={[{ required: true }]}>
              <InputNumber min={1} max={5} style={{ width: '100%' }} />
            </Form.Item>
            <Form.Item name="topeDiario" label="Tope diario">
              <InputNumber min={0} style={{ width: '100%' }} />
            </Form.Item>
            <Form.Item name="topeMensual" label="Tope mensual">
              <InputNumber min={0} style={{ width: '100%' }} />
            </Form.Item>
            <Form.Item
              className="config-form-span"
              name="reglasPrivacidad"
              label="Reglas de privacidad"
              rules={[{ required: true }]}
            >
              <Input.TextArea rows={4} />
            </Form.Item>
            <div className="config-acciones config-form-span">
              <Button type="primary" htmlType="submit" loading={guardando}>
                Guardar
              </Button>
            </div>
          </Form>
        </article>
      )}
    </section>
  );
}
