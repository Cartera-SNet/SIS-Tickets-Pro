import { Button, Form, Input, Modal, Select } from 'antd';
import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ErrorHttp, api, prepararCsrf } from '../api/http';
import { MarcaSis } from '../components/MarcaSis';
import { useAlerta } from '../ui/alerta';

type Servidor = { descripcion: string };
type Empresa = { cod: string; nombre: string; sede: string };

export function LoginPage() {
  const navigate = useNavigate();
  const alertar = useAlerta();
  const [servidores, setServidores] = useState<Servidor[]>([]);
  const [cargandoServidores, setCargandoServidores] = useState(true);
  const [empresas, setEmpresas] = useState<Empresa[]>([]);
  const [empresaElegida, setEmpresaElegida] = useState('');
  const [token, setToken] = useState('');
  const [ocupado, setOcupado] = useState(false);

  const cargarServidores = useCallback(async () => {
    setCargandoServidores(true);
    try {
      await prepararCsrf();
      const cuerpo = await api<{ servidores: Servidor[] }>('/api/auth/servidores');
      setServidores(cuerpo.servidores);
    } catch (error) {
      setServidores([]);
      alertar(texto(error), 'error');
    } finally {
      setCargandoServidores(false);
    }
  }, [alertar]);

  useEffect(() => {
    void cargarServidores();
  }, [cargarServidores]);

  async function conectar(valores: { usuario: string; password: string; servidor: string }) {
    setOcupado(true);
    try {
      const cuerpo = await api<{ token: string; empresas: Empresa[] }>('/api/auth/esculapio/conectar', {
        method: 'POST',
        body: {
          usuario: valores.usuario.trim(),
          password: valores.password,
          servidor: valores.servidor,
        },
      });
      if (!cuerpo.empresas.length || !cuerpo.token) {
        alertar('El usuario no tiene empresas asociadas.', 'warning');
        return;
      }
      setToken(cuerpo.token);
      setEmpresas(cuerpo.empresas);
      setEmpresaElegida(cuerpo.empresas[0]?.cod ?? '');
    } catch (error) {
      alertar(texto(error), 'error');
    } finally {
      setOcupado(false);
    }
  }

  async function elegirEmpresa(empresa: string) {
    if (!empresa || ocupado) {
      return;
    }
    setOcupado(true);
    try {
      await api('/api/auth/esculapio/login', { method: 'POST', body: { token, empresa } });
      navigate('/acceso');
    } catch (error) {
      alertar(texto(error), 'error');
    } finally {
      setOcupado(false);
    }
  }

  function cerrarModalEmpresas() {
    if (ocupado) {
      return;
    }
    setEmpresas([]);
    setEmpresaElegida('');
    setToken('');
  }

  async function gmail() {
    setOcupado(true);
    try {
      const inicio = await api<{ state: string; modo: string; url: string }>('/api/auth/google/iniciar', {
        method: 'POST',
      });
      if (inicio.modo === 'mock') {
        const callback = await api<{ token: string }>('/api/auth/google/callback', {
          method: 'POST',
          body: { state: inicio.state },
        });
        navigate(`/acceso?token=${encodeURIComponent(callback.token)}`);
        return;
      }
      window.location.assign(inicio.url);
    } catch (error) {
      alertar(texto(error), 'error');
    } finally {
      setOcupado(false);
    }
  }

  return (
    <main className="login-hero">
      <section className="login-copy">
        <MarcaSis variante="completa" className="marca-login" />
        <h1>Soporte de hardware, redes y aplicaciones básicas</h1>
        <p>
          Reporta fallas de tu equipo, impresora, conexión o programas de oficina. También puedes escribirnos por
          WhatsApp y nuestro asistente te atiende de inmediato.
        </p>
        <div className="login-pills" aria-label="Alcance">
          <span>Hardware</span>
          <span>Redes</span>
          <span>Aplicaciones básicas</span>
        </div>
      </section>

      <section className="login-card">
        <h1>Ingreso</h1>
        <p>Entra con tu usuario de Esculapio para ver las empresas asignadas, o usa Gmail.</p>

        <Form layout="vertical" onFinish={(valores) => void conectar(valores)}>
          <Form.Item name="usuario" label="Usuario" rules={[{ required: true, message: 'Escribe el usuario' }]}>
            <Input autoComplete="username" disabled={ocupado} />
          </Form.Item>
          <Form.Item
            name="password"
            label="Contraseña"
            rules={[{ required: true, message: 'Escribe la contraseña' }]}
          >
            <Input.Password autoComplete="current-password" disabled={ocupado} />
          </Form.Item>
          <Form.Item name="servidor" label="Servidor" rules={[{ required: true, message: 'Elige el servidor' }]}>
            <Select
              loading={cargandoServidores}
              disabled={ocupado || cargandoServidores}
              placeholder={cargandoServidores ? 'Cargando servidores…' : 'Elige el servidor'}
              options={servidores.map((servidor) => ({
                value: servidor.descripcion,
                label: servidor.descripcion,
              }))}
            />
          </Form.Item>
          <Button type="primary" htmlType="submit" loading={ocupado} disabled={cargandoServidores} block>
            {ocupado ? 'Entrando…' : 'Entrar'}
          </Button>
          {!cargandoServidores && servidores.length === 0 && (
            <Button style={{ marginTop: 10 }} onClick={() => void cargarServidores()} block>
              Reintentar servidores
            </Button>
          )}
        </Form>

        <Button style={{ marginTop: 12 }} onClick={() => void gmail()} disabled={ocupado} block>
          Continuar con Gmail
        </Button>

        <p className="login-pie">
          ¿No tienes usuario de Esculapio? Ingresa con Gmail o reporta por WhatsApp.
        </p>
      </section>

      <Modal
        centered
        open={empresas.length > 0}
        title="Seleccionar empresa"
        onCancel={cerrarModalEmpresas}
        footer={[
          <Button key="cancelar" onClick={cerrarModalEmpresas} disabled={ocupado}>
            Cancelar
          </Button>,
          <Button
            key="aceptar"
            type="primary"
            loading={ocupado}
            disabled={!empresaElegida}
            onClick={() => void elegirEmpresa(empresaElegida)}
          >
            Aceptar
          </Button>,
        ]}
        width={520}
      >
        <p style={{ marginTop: 0, color: 'var(--text-muted)', fontSize: 13 }}>
          Haz doble clic sobre una empresa o márcala y pulsa <strong>Aceptar</strong>.
        </p>
        <div
          role="radiogroup"
          aria-label="Empresas asignadas"
          style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 340, overflowY: 'auto' }}
        >
          {empresas.map((empresa) => {
            const seleccionada = empresaElegida === empresa.cod;
            return (
              <label
                key={empresa.cod}
                onClick={() => setEmpresaElegida(empresa.cod)}
                onDoubleClick={() => void elegirEmpresa(empresa.cod)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 12,
                  padding: '10px 12px',
                  borderRadius: 10,
                  border: `1px solid ${seleccionada ? 'var(--sis-primario, #2d9b8f)' : 'var(--border)'}`,
                  background: seleccionada ? 'rgba(45, 155, 143, 0.14)' : 'var(--bg-card-2)',
                  cursor: ocupado ? 'not-allowed' : 'pointer',
                  userSelect: 'none',
                }}
              >
                <input
                  type="radio"
                  name="empresa-esculapio"
                  value={empresa.cod}
                  checked={seleccionada}
                  disabled={ocupado}
                  onChange={() => setEmpresaElegida(empresa.cod)}
                />
                <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                  <strong>{empresa.nombre || empresa.cod}</strong>
                  <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                    Código: {empresa.cod}
                    {empresa.sede ? ` · ${empresa.sede}` : ''}
                  </span>
                </div>
              </label>
            );
          })}
        </div>
      </Modal>
    </main>
  );
}

function texto(error: unknown): string {
  return error instanceof ErrorHttp || error instanceof Error ? error.message : 'No se pudo completar el ingreso.';
}
