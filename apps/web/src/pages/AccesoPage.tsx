import { Button, Checkbox, Form, Input, Select } from 'antd';
import { useEffect, useState } from 'react';
import { useAlerta } from '../ui/alerta';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ErrorHttp, type Sesion, api, prepararCsrf } from '../api/http';
import { MarcaSis } from '../components/MarcaSis';

type Catalogo = {
  sedes: { id: string; nombre: string }[];
  areas: { id: string; nombre: string; sedeId: string | null }[];
  ubicaciones: { id: string; nombre: string; sedeId: string; piso: string | null }[];
};

export function AccesoPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const token = params.get('token');
  /** Si el dominio del correo ya define la empresa, no se pregunta. El servidor lo confirma de todos modos. */
  const sedeFija = params.get('sede');
  const [formularioGmail] = Form.useForm();
  const [sesion, setSesion] = useState<Sesion | null>(null);
  const [catalogo, setCatalogo] = useState<Catalogo | null>(null);
  const alertar = useAlerta();
  const [codigo, setCodigo] = useState('');
  const [codigoPrueba, setCodigoPrueba] = useState('');

  useEffect(() => {
    prepararCsrf().catch(() => undefined);
    api<Catalogo>('/api/auth/catalogo')
      .then(setCatalogo)
      .catch((error: unknown) => alertar(mensaje(error)));
    if (!token) {
      api<Sesion>('/api/auth/me')
        .then((actual) => {
          setSesion(actual);
          if (actual.puedeEntrar && !actual.faltaPerfil) {
            navigate('/');
          }
        })
        .catch(() => navigate('/login'));
    }
  }, [navigate, token]);

  async function completarGmail(valores: { sedeId?: string; areaId: string }) {
    try {
      await api('/api/auth/google/completar', {
        method: 'POST',
        body: { token, areaId: valores.areaId, ...(sedeFija ? {} : { sedeId: valores.sedeId }) },
      });
      navigate('/acceso');
    } catch (error) {
      alertar(mensaje(error));
    }
  }

  async function guardarPerfil(valores: {
    correoNotificaciones: string;
    ubicacionHabitualId: string;
    celular?: string;
    autorizaDatos?: boolean;
  }) {
    try {
      const cuerpo = await api<{ requiereCodigo: boolean; codigoPrueba?: string }>('/api/auth/perfil', {
        method: 'POST',
        body: valores,
      });
      if (cuerpo.requiereCodigo) {
        setCodigoPrueba(cuerpo.codigoPrueba ?? '');
        alertar('Te enviamos un código. Si WhatsApp está simulado, úsalo aquí.');
        return;
      }
      navigate('/');
    } catch (error) {
      alertar(mensaje(error));
    }
  }

  async function confirmar() {
    try {
      await api('/api/auth/celular/confirmar', { method: 'POST', body: { codigo } });
      navigate('/');
    } catch (error) {
      alertar(mensaje(error));
    }
  }

  return (
    <main className="acceso-shell">
      <section className="acceso-card">
        <MarcaSis className="marca-acceso" sobre="claro" />
        <h1>Empresa, sede y contacto</h1>
        <p>Confirma dónde trabajas y cómo te avisamos. Los datos de Esculapio o del catálogo local alimentan la sesión.</p>
        {token && (
          <Form
            form={formularioGmail}
            layout="vertical"
            onFinish={completarGmail}
            onValuesChange={(cambio) => {
              if ('sedeId' in cambio) formularioGmail.setFieldValue('areaId', undefined);
            }}
          >
            <p style={{ marginTop: 0 }}>{sedeFija ? 'Elige tu área.' : 'Elige tu empresa y tu área.'}</p>
            {!sedeFija && (
              <Form.Item name="sedeId" label="Empresa" rules={[{ required: true, message: 'Elige tu empresa' }]}>
                <Select options={(catalogo?.sedes ?? []).map((sede) => ({ value: sede.id, label: sede.nombre }))} />
              </Form.Item>
            )}
            <Form.Item noStyle shouldUpdate={(antes, ahora) => antes.sedeId !== ahora.sedeId}>
              {({ getFieldValue }) => {
                const sede = sedeFija ?? (getFieldValue('sedeId') as string | undefined);
                const areas = (catalogo?.areas ?? []).filter((area) => !area.sedeId || area.sedeId === sede);
                return (
                  <Form.Item name="areaId" label="Área" rules={[{ required: true, message: 'Elige el área' }]}>
                    <Select
                      disabled={!sede}
                      options={areas.map((area) => ({ value: area.id, label: area.nombre }))}
                    />
                  </Form.Item>
                );
              }}
            </Form.Item>
            <Button type="primary" htmlType="submit" block>
              Continuar
            </Button>
          </Form>
        )}
        {sesion && (
          <Form layout="vertical" onFinish={guardarPerfil} initialValues={{ correoNotificaciones: sesion.correoNotificaciones ?? '' }}>
            <Form.Item
              name="ubicacionHabitualId"
              label="Ubicación habitual"
              rules={[{ required: true, message: 'Confirma dónde trabajas' }]}
            >
              <Select
                options={(catalogo?.ubicaciones ?? []).map((ubicacion) => ({
                  value: ubicacion.id,
                  label: ubicacion.piso ? `${ubicacion.nombre} · piso ${ubicacion.piso}` : ubicacion.nombre,
                }))}
              />
            </Form.Item>
            <Form.Item
              name="correoNotificaciones"
              label="Correo de notificaciones"
              rules={[{ required: true, type: 'email', message: 'Escribe un correo válido' }]}
            >
              <Input />
            </Form.Item>
            {sesion.celularPermitido && !sesion.celularVerificado && (
              <>
                <Form.Item name="celular" label="Celular para alertas por WhatsApp">
                  <Input />
                </Form.Item>
                <Form.Item name="autorizaDatos" valuePropName="checked">
                  <Checkbox>
                    Autorizo recibir notificaciones de mis tickets por WhatsApp (Ley 1581 de 2012).
                  </Checkbox>
                </Form.Item>
              </>
            )}
            <Button type="primary" htmlType="submit" block>
              Ingresar al sistema
            </Button>
          </Form>
        )}
        {codigoPrueba && <p>Código de prueba: {codigoPrueba}</p>}
        {codigoPrueba && (
          <Form layout="inline" onFinish={confirmar} style={{ marginTop: 12 }}>
            <Input value={codigo} onChange={(evento) => setCodigo(evento.target.value)} maxLength={6} aria-label="Código" />
            <Button htmlType="submit" type="primary">
              Verificar celular
            </Button>
          </Form>
        )}
      </section>
    </main>
  );
}

function mensaje(error: unknown): string {
  return error instanceof ErrorHttp || error instanceof Error ? error.message : 'No se pudo guardar.';
}
