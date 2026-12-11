import {
  BankFilled,
  CalendarFilled,
  CheckCircleFilled,
  EditFilled,
  FileTextFilled,
  LaptopOutlined,
  MedicineBoxFilled,
  MessageFilled,
  PaperClipOutlined,
  PictureFilled,
  ProfileFilled,
  TagFilled,
  ToolFilled,
  UserOutlined,
} from '@ant-design/icons';
import { ConfigProvider } from 'antd';
import type { ReactNode } from 'react';
import { useLogoEmpresa } from '../lib/logo-empresa';
import { normalizarNombre } from '../lib/nombre';
import { fechaActa } from '../ui/acta';

export type ContenidoActa = {
  identificacion: { numero: string; version: number; referencia: string; ticketId?: string };
  personas: { solicitante: string; sede: string; ubicacion: string; tecnico?: string; empresa?: string };
  equipo: { placa: string | null; serial: string | null; nombre?: string | null };
  fechas: { apertura: string; solucion: string | null; atencion?: string | null };
  trabajo: { diagnostico: string; actividades: string; repuestos: string; estadoFinal: string };
  checklist: { itemId?: string; texto?: string; resultado?: string }[];
  observaciones: string;
  evidencias?: string[];
  confirmacionSolicitante?: string | null;
};

function Dato({ nombre, valor, icono, ancho }: { nombre: string; valor: ReactNode; icono?: ReactNode; ancho?: number }) {
  return (
    <div className="hoja-dato" style={ancho ? { flexGrow: ancho } : undefined}>
      <span>{nombre}</span>
      <strong>
        {icono}
        {valor}
      </strong>
    </div>
  );
}

function Bloque({ titulo, icono, children }: { titulo: string; icono: ReactNode; children: ReactNode }) {
  return (
    <section className="hoja-bloque">
      <h2>
        {icono}
        {titulo}
      </h2>
      {children}
    </section>
  );
}

/** El acta con el mismo diseño del PDF, con los espacios de firma dentro de la hoja. */
export function HojaActa({
  contenido: c,
  firmaTecnico,
  firmaSolicitante,
}: {
  contenido: ContenidoActa;
  firmaTecnico: ReactNode;
  firmaSolicitante: ReactNode;
}) {
  const preventivo = !c.identificacion.ticketId;
  const empresa = c.personas.empresa ?? c.personas.sede;
  const logo = useLogoEmpresa(empresa);
  const chequeo = c.checklist.filter((fila) => fila.texto);
  const soloCodigos = chequeo.some((fila) => fila.itemId && c.trabajo.actividades.startsWith(`${fila.itemId}: `));
  const nombreEquipo = c.equipo.nombre ?? c.equipo.placa ?? 'Sin nombre';
  const operativo = /^operativo/i.test(c.trabajo.estadoFinal ?? '');
  const confirmacion = c.confirmacionSolicitante?.replace(/\d{4}-\d{2}-\d{2}T[\d:.]+Z/g, (iso) => fechaActa(iso));

  const bloques: { titulo: string; icono: ReactNode; cuerpo: ReactNode }[] = [
    {
      titulo: 'Datos del servicio',
      icono: <BankFilled />,
      cuerpo: (
        <>
          <div className="hoja-fila">
            <Dato nombre="Empresa" valor={empresa} />
            <Dato nombre="Sede" valor={c.personas.sede} />
            <Dato nombre="Ubicación" valor={c.personas.ubicacion} />
          </div>
          <div className="hoja-fila">
            <Dato
              nombre={preventivo ? 'Jefe de área / responsable' : 'Solicitante'}
              valor={normalizarNombre(c.personas.solicitante)}
              icono={<UserOutlined />}
            />
            <Dato nombre="Técnico" valor={c.personas.tecnico ? normalizarNombre(c.personas.tecnico) : '—'} icono={<UserOutlined />} />
          </div>
        </>
      ),
    },
    {
      titulo: 'Equipo',
      icono: <LaptopOutlined />,
      cuerpo: (
        <div className="hoja-fila">
          <Dato nombre="Equipo" valor={nombreEquipo} />
          <Dato nombre="Placa" valor={c.equipo.placa && c.equipo.placa !== nombreEquipo ? c.equipo.placa : '—'} />
          <Dato nombre="Serial" valor={c.equipo.serial ?? 'Sin serial'} />
        </div>
      ),
    },
    {
      titulo: 'Fechas',
      icono: <CalendarFilled />,
      cuerpo: (
        <div className="hoja-fila">
          <Dato nombre="Apertura" valor={fechaActa(c.fechas.apertura)} icono={<CalendarFilled />} />
          <Dato nombre="Atención" valor={c.fechas.atencion ? fechaActa(c.fechas.atencion) : '—'} icono={<CalendarFilled />} />
          <Dato
            nombre="Solución"
            valor={c.fechas.solucion ? fechaActa(c.fechas.solucion) : '—'}
            icono={c.fechas.solucion ? <CheckCircleFilled className="hoja-azul" /> : <CalendarFilled />}
          />
        </div>
      ),
    },
    { titulo: 'Diagnóstico', icono: <MedicineBoxFilled />, cuerpo: <p>{c.trabajo.diagnostico || 'Sin información'}</p> },
    {
      titulo: 'Actividades realizadas',
      icono: <CheckCircleFilled />,
      cuerpo: <p>{soloCodigos ? 'Revisión según la lista de chequeo.' : c.trabajo.actividades || 'Sin información'}</p>,
    },
    {
      titulo: 'Repuestos y estado final',
      icono: <ProfileFilled />,
      cuerpo: (
        <div className="hoja-fila">
          <Dato nombre="Repuestos" valor={c.trabajo.repuestos || 'Ninguno'} ancho={2} />
          <Dato
            nombre="Estado final"
            valor={c.trabajo.estadoFinal || '—'}
            icono={operativo ? <CheckCircleFilled className="hoja-verde" /> : <ToolFilled className="hoja-azul" />}
          />
        </div>
      ),
    },
    ...(preventivo && chequeo.length
      ? [
          {
            titulo: 'Lista de chequeo y valores medidos',
            icono: <ProfileFilled />,
            cuerpo: (
              <table className="hoja-chequeo">
                <tbody>
                  {chequeo.map((fila, i) => (
                    <tr key={fila.itemId ?? i}>
                      <td>{fila.texto}</td>
                      <td>{fila.resultado}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ),
          },
        ]
      : []),
    {
      titulo: preventivo ? 'Observaciones del jefe de área' : 'Observaciones del solicitante',
      icono: <MessageFilled />,
      cuerpo: <p>{c.observaciones || 'Sin observaciones'}</p>,
    },
    ...(confirmacion
      ? [{ titulo: 'Confirmación de la solución', icono: <CheckCircleFilled />, cuerpo: <p>{confirmacion}</p> }]
      : []),
    ...(c.evidencias?.length
      ? [
          {
            titulo: 'Evidencias adjuntas',
            icono: <PaperClipOutlined />,
            cuerpo: (
              <ul className="hoja-evidencias">
                {c.evidencias.map((archivo, i) => (
                  <li key={`${archivo}-${i}`}>
                    <PictureFilled />
                    {archivo}
                  </li>
                ))}
              </ul>
            ),
          },
        ]
      : []),
  ];

  const datosActa: [ReactNode, string, ReactNode][] = [
    [<FileTextFilled key="a" />, 'Acta', c.identificacion.numero],
    [<CalendarFilled key="v" />, 'Versión', c.identificacion.version],
    [<TagFilled key="t" />, preventivo ? 'Orden' : 'Ticket', c.identificacion.referencia],
  ];

  return (
    <ConfigProvider theme={{ inherit: false, token: { colorPrimary: '#14539a', fontFamily: 'Inter, sans-serif' } }}>
      <article className="hoja-acta">
        <header className="hoja-cabeza">
          <div className="hoja-logo">{logo ? <img src={logo} alt={`Logo de ${empresa}`} /> : <strong>{empresa}</strong>}</div>
          <div className="hoja-titulo">
            <h1>ACTA DE CIERRE DE SERVICIO</h1>
            <span>{preventivo ? 'Mantenimiento preventivo' : 'Mantenimiento correctivo'}</span>
          </div>
          <dl>
            {datosActa.map(([icono, nombre, valor]) => (
              <div key={nombre}>
                <dt>
                  {icono}
                  {nombre}
                </dt>
                <dd>{valor}</dd>
              </div>
            ))}
          </dl>
        </header>
        {bloques.map((bloque, i) => (
          <Bloque key={bloque.titulo} titulo={`${i + 1}. ${bloque.titulo}`} icono={bloque.icono}>
            {bloque.cuerpo}
          </Bloque>
        ))}
        <Bloque titulo={`${bloques.length + 1}. Firmas`} icono={<EditFilled />}>
          <div className="hoja-firmas">
            <div className="hoja-firma">{firmaTecnico}</div>
            <div className="hoja-firma">{firmaSolicitante}</div>
          </div>
        </Bloque>
        <footer className="hoja-pie">
          <span>
            Mesa de Ayuda TI - {c.identificacion.numero} v{c.identificacion.version}
          </span>
          <div className="hoja-sello">
            <div>
              <img src="/logos-empresas/sis-icono.png" alt="" />
              <b>SIS</b>
            </div>
            <small>Soluciones que impulsan tu operación</small>
          </div>
        </footer>
      </article>
    </ConfigProvider>
  );
}
