import {
  ApartmentOutlined,
  BankOutlined,
  BellOutlined,
  DatabaseOutlined,
  MailOutlined,
  MessageOutlined,
  HistoryOutlined,
  RobotOutlined,
  TeamOutlined,
} from '@ant-design/icons';
import { Button } from 'antd';
import { useEffect, useState, type ReactNode } from 'react';
import { useAlerta } from '../ui/alerta';
import { Link, useOutletContext } from 'react-router-dom';
import { ErrorHttp, type Sesion, api } from '../api/http';
import { rutaPermitida } from '../navigation';
import { useAvisarEnVista } from '../ui/avisar';
import { PantallaVacia } from '../components/PantallaVacia';

type Fallo = { id: string; nombre: string; reintentos: number; fecha: string };

const ENLACES: { to: string; titulo: string; nota: string; notaPropia?: string; icono: ReactNode }[] = [
  {
    to: '/inventario',
    titulo: 'Inventario por empresa',
    nota: 'Esquema dinámico, alta manual e importación Excel.',
    icono: <DatabaseOutlined />,
  },
  {
    to: '/configuracion/catalogos',
    titulo: 'Catálogos y tiempos',
    nota: 'Categorías, sedes, tipos de personal y ANS.',
    notaPropia: 'Las áreas de tus sedes.',
    icono: <ApartmentOutlined />,
  },
  {
    to: '/configuracion/usuarios',
    titulo: 'Usuarios y roles',
    nota: 'Vincula Esculapio, correo y WhatsApp.',
    notaPropia: 'Técnicos y solicitantes de tus empresas.',
    icono: <TeamOutlined />,
  },
  {
    to: '/configuracion/empresas-externas',
    titulo: 'Empresas externas',
    nota: 'Empresas fuera de Esculapio y sus personas.',
    icono: <BankOutlined />,
  },
  {
    to: '/configuracion/dominios',
    titulo: 'Dominios permitidos',
    nota: 'Qué correos pueden ingresar con Google.',
    icono: <MailOutlined />,
  },
  {
    to: '/configuracion/matriz',
    titulo: 'Matriz de avisos',
    nota: 'Qué evento notifica y por qué canal.',
    icono: <BellOutlined />,
  },
  {
    to: '/configuracion/agente',
    titulo: 'Agente IA',
    nota: 'Confianza, intentos guiados y privacidad.',
    icono: <RobotOutlined />,
  },
  {
    to: '/configuracion/historial',
    titulo: 'Historial de cambios',
    nota: 'Roles, bajas, claves y tickets cancelados.',
    icono: <HistoryOutlined />,
  },
  {
    to: '/configuracion/plantillas',
    titulo: 'Plantillas de WhatsApp',
    nota: 'Estado de aprobación en Meta.',
    icono: <MessageOutlined />,
  },
];

export function ConfiguracionPage() {
  const sesion = useOutletContext<Sesion | null>();
  const avisar = useAvisarEnVista();
  const [fallidos, setFallidos] = useState<Fallo[]>([]);
  const alertar = useAlerta();
  const puede = sesion?.permisos.includes('configuracion.editar') ?? false;

  useEffect(() => {
    if (!puede) {
      return;
    }
    api<Fallo[]>('/api/cola/fallidos')
      .then(setFallidos)
      .catch((error: unknown) => alertar(error instanceof ErrorHttp ? error.message : 'La cola no responde.'));
  }, [puede]);

  async function ensayar() {
    try {
      await api('/api/cola/ensayo', { method: 'POST' });
      avisar('Se encoló un fallo de prueba. Actualiza para verlo en la lista.');
      const lista = await api<Fallo[]>('/api/cola/fallidos');
      setFallidos(lista);
    } catch (error) {
      avisar(error instanceof ErrorHttp ? error.message : 'No se pudo encolar.');
    }
  }

  return (
    <section className="config-page">
      <div className="pagina-cabecera">
        <div>
          <h1>Configuración</h1>
          <p>{puede ? 'Administración de catálogos, usuarios, avisos y el agente.' : 'Lo que puedes ajustar en tus empresas.'}</p>
        </div>
      </div>

      <div className="config-rejilla">
        {ENLACES.filter((enlace) => rutaPermitida(enlace.to, sesion?.permisos ?? [])).map((enlace) => (
          <Link key={enlace.to} className="enlace-config enlace-config-rico" to={enlace.to}>
            <span className="enlace-config-icono" aria-hidden="true">
              {enlace.icono}
            </span>
            <span className="enlace-config-texto">
              <strong>{enlace.titulo}</strong>
              <small>{!puede && enlace.notaPropia ? enlace.notaPropia : enlace.nota}</small>
            </span>
          </Link>
        ))}
      </div>

      {puede && (
        <article className="panel-tarjeta">
          <div className="panel-titulo">
            <h2>Cola de trabajos fallidos</h2>
            <span className="chip-suave">{fallidos.length} pendientes</span>
          </div>
          <p>WhatsApp, correo, recordatorios y órdenes se reintentan con espera creciente.</p>
          <div className="config-acciones">
            <Button onClick={() => void ensayar()}>Encolar un fallo de prueba</Button>
          </div>
          {fallidos.length === 0 ? (
            <PantallaVacia
              titulo="No hay trabajos fallidos"
              texto="Cuando un envío falle aparecerá aquí con sus reintentos."
            />
          ) : (
            <div className="tabla-scroll">
              <table className="tabla-sis">
                <thead>
                  <tr>
                    <th>Trabajo</th>
                    <th>Reintentos</th>
                    <th>Fecha</th>
                  </tr>
                </thead>
                <tbody>
                  {fallidos.map((fallo) => (
                    <tr key={fallo.id}>
                      <td>{fallo.nombre}</td>
                      <td>{fallo.reintentos}</td>
                      <td>{fallo.fecha ? new Date(fallo.fecha).toLocaleString('es-CO') : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </article>
      )}
    </section>
  );
}
