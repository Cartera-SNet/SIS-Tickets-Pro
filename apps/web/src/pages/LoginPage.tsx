import { Button, Form, Input, Select } from 'antd';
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
    } catch (error) {
      alertar(texto(error), 'error');
    } finally {
      setOcupado(false);
    }
  }

  async function elegirEmpresa(empresa: string) {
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

        {empresas.length === 0 ? (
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
        ) : (
          <Form
            layout="vertical"
            onFinish={(valores: { empresa: string }) => void elegirEmpresa(valores.empresa)}
          >
            <Form.Item name="empresa" label="Empresa y sede" rules={[{ required: true, message: 'Elige la empresa' }]}>
              <Select
                disabled={ocupado}
                placeholder="Elige la empresa"
                options={empresas.map((empresa) => ({
                  value: empresa.cod,
                  label: empresa.sede ? `${empresa.nombre} · ${empresa.sede}` : empresa.nombre,
                }))}
              />
            </Form.Item>
            <Button type="primary" htmlType="submit" loading={ocupado} block>
              Entrar al sistema
            </Button>
            <Button
              style={{ marginTop: 10 }}
              disabled={ocupado}
              onClick={() => {
                setEmpresas([]);
                setToken('');
              }}
              block
            >
              Cambiar usuario o servidor
            </Button>
          </Form>
        )}

        <Button style={{ marginTop: 12 }} onClick={() => void gmail()} disabled={ocupado} block>
          Continuar con Gmail
        </Button>

        <p className="login-pie">
          ¿No tienes usuario de Esculapio? Ingresa con Gmail o reporta por WhatsApp.
        </p>
      </section>
    </main>
  );
}

function texto(error: unknown): string {
  return error instanceof ErrorHttp || error instanceof Error ? error.message : 'No se pudo completar el ingreso.';
}
