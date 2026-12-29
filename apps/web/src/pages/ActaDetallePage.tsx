import { Button, Input, Modal } from 'antd';
import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ErrorHttp, api } from '../api/http';
import { mostrarAlerta } from '../ui/alerta';
import { HojaActa, type ContenidoActa } from '../components/HojaActa';
import { useLienzoFirma } from '../components/LienzoFirma';
import { ESTADO_ACTA, METODO_FIRMA, fechaActa } from '../ui/acta';
import { normalizarNombre } from '../lib/nombre';
import { Cargando } from '../ui/Cargando';

type ActaDetalle = {
  id: string;
  numero: string;
  version: number;
  estado: string;
  contenido: ContenidoActa;
  codigoVerificacion: string | null;
  tienePdf: boolean;
  admiteFirma?: boolean;
  motivoRechazo?: string | null;
  versionSiguiente?: { id: string; version: number } | null;
  puedeNuevaVersion?: boolean;
  ticket: { id: string; numero: string } | null;
  orden: { id: string; numero: string } | null;
  tecnicoFirmo: boolean;
  solicitanteFirmo: boolean;
  firmas: {
    rol: string;
    resultado: string;
    metodo: string;
    fecha: string;
    firmante: string;
    imagen?: string | null;
  }[];
};

export function ActaDetallePage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const [acta, setActa] = useState<ActaDetalle | null>(null);
  const [cargando, setCargando] = useState(true);
  const [codigo, setCodigo] = useState('');
  const [motivo, setMotivo] = useState('');
  const [enlace, setEnlace] = useState('');
  const [nueva, setNueva] = useState<{ diagnostico: string; actividades: string; repuestos: string; estadoFinal: string } | null>(
    null,
  );
  const [creando, setCreando] = useState(false);

  const cargar = useCallback(async () => {
    try {
      const cuerpo = await api<ActaDetalle>(`/api/actas/${id}`);
      setActa(cuerpo);
    } catch (error) {
      void mostrarAlerta(error instanceof ErrorHttp ? error.message : 'No se pudo cargar el acta.', 'error');
    } finally {
      setCargando(false);
    }
  }, [id]);

  useEffect(() => {
    setCodigo('');
    setMotivo('');
    setEnlace('');
    void cargar();
  }, [cargar]);

  async function crearVersion() {
    if (!acta || !nueva) return;
    const trabajo = {
      diagnostico: nueva.diagnostico.trim(),
      actividades: nueva.actividades.trim(),
      repuestos: nueva.repuestos.trim(),
      estadoFinal: nueva.estadoFinal.trim(),
    };
    if (trabajo.diagnostico.length < 4 || trabajo.actividades.length < 4 || trabajo.estadoFinal.length < 3) {
      void mostrarAlerta('Completa el diagnóstico, las acciones y el estado final.', 'warning');
      return;
    }
    setCreando(true);
    try {
      const creada = await api<{ id: string }>('/api/actas', {
        method: 'POST',
        body: {
          ...(acta.ticket ? { ticketId: acta.ticket.id } : { ordenId: acta.orden?.id }),
          ...trabajo,
          observaciones: acta.contenido.observaciones || undefined,
          nuevaVersion: true,
        },
      });
      setNueva(null);
      navigate(`/actas/${creada.id}`);
      void mostrarAlerta('Versión nueva creada. Firma como técnico para continuar.', 'success');
    } catch (error) {
      void mostrarAlerta(error instanceof ErrorHttp ? error.message : 'No se pudo crear la versión nueva.', 'warning');
    } finally {
      setCreando(false);
    }
  }

  const admiteFirma = acta?.estado === 'PENDIENTE_DE_FIRMA' && acta.admiteFirma !== false;
  const tecnicoFirmo = Boolean(acta?.tecnicoFirmo);
  const puedeFirmarTecnico = Boolean(admiteFirma && !tecnicoFirmo);
  const puedeFirmarSolicitante = Boolean(admiteFirma && tecnicoFirmo);

  const lienzoTecnico = useLienzoFirma(puedeFirmarTecnico);
  const lienzoSolicitante = useLienzoFirma(puedeFirmarSolicitante);

  async function ejecutar(accion: () => Promise<void>) {
    try {
      await accion();
    } catch (error) {
      void mostrarAlerta(error instanceof ErrorHttp ? error.message : 'No se pudo completar la firma.', 'warning');
    }
  }

  const preventivo = Boolean(acta && !acta.contenido.identificacion.ticketId);
  const firmaDe = (rol: string) => acta?.firmas.find((firma) => firma.rol === rol && firma.resultado === 'FIRMO');

  /** Recuadro de una firma que ya quedó registrada, o vacío si el acta se cerró sin ella. */
  function firmaRegistrada(rol: string, titulo: string) {
    const firma = firmaDe(rol);
    return (
      <>
        <h3>{titulo}</h3>
        {firma?.imagen ? (
          <img className="hoja-firma-espacio" src={firma.imagen} alt={`Firma de ${firma.firmante}`} />
        ) : (
          <div className="hoja-firma-espacio">{firma ? 'Firmado, sin trazo dibujado' : 'Sin firma'}</div>
        )}
        {firma && (
          <p className="hoja-firma-ayuda">
            <strong>{normalizarNombre(firma.firmante)}</strong>
            <br />
            {fechaActa(firma.fecha)} · {METODO_FIRMA[firma.metodo] ?? firma.metodo}
          </p>
        )}
      </>
    );
  }

  const cuadroTecnico = puedeFirmarTecnico ? (
    <>
      <h3>Firma del técnico</h3>
      <canvas
        ref={lienzoTecnico.ref}
        className="hoja-firma-espacio"
        width={600}
        height={200}
        aria-label="Lienzo de firma del técnico"
      />
      <p className="hoja-firma-ayuda">Firma dentro del recuadro. El técnico firma primero.</p>
      <div className="hoja-botones">
        <Button
          type="primary"
          onClick={() =>
            void ejecutar(async () => {
              await api(`/api/actas/${id}/firma-tecnico`, {
                method: 'POST',
                body: { imagen: lienzoTecnico.imagen() },
              });
              void mostrarAlerta('Firmaste como técnico. Ahora pide el código o crea el enlace.', 'success');
              await cargar();
            })
          }
        >
          Firmar como técnico
        </Button>
        <Button onClick={lienzoTecnico.limpiar}>Limpiar</Button>
      </div>
    </>
  ) : (
    firmaRegistrada('TECNICO', 'Firma del técnico')
  );

  const tituloSegunda = preventivo ? 'Firma del jefe de área' : 'Firma del solicitante';
  const cuadroSolicitante = puedeFirmarSolicitante ? (
    <>
      <h3>{tituloSegunda}</h3>
      <canvas
        ref={lienzoSolicitante.ref}
        className="hoja-firma-espacio"
        width={600}
        height={200}
        aria-label="Lienzo de firma del solicitante"
      />
      <p className="hoja-firma-ayuda">
        Si firma aquí mismo: pide el código, que le llega a esa persona, y que lo escriba antes de firmar.
      </p>
      <div className="hoja-botones">
        <Button
          onClick={() =>
            void ejecutar(async () => {
              const cuerpo = await api<{ codigoPrueba?: string }>(`/api/actas/${id}/codigo`, { method: 'POST' });
              void mostrarAlerta(
                cuerpo.codigoPrueba ? `Código de prueba: ${cuerpo.codigoPrueba}` : 'Código enviado.',
                'info',
              );
            })
          }
        >
          Pedir código
        </Button>
        <Button onClick={lienzoSolicitante.limpiar}>Limpiar</Button>
      </div>
      <Input
        style={{ maxWidth: 220 }}
        value={codigo}
        onChange={(evento) => setCodigo(evento.target.value)}
        placeholder="Código de 6 dígitos"
        maxLength={6}
      />
      <Input.TextArea
        value={motivo}
        onChange={(evento) => setMotivo(evento.target.value)}
        placeholder="Si no quedó resuelto, escribe aquí el motivo"
        rows={2}
      />
      <div className="hoja-botones">
        <Button
          type="primary"
          onClick={() =>
            void ejecutar(async () => {
              const cuerpo = await api<{ codigo: string }>(`/api/actas/${id}/firma-solicitante`, {
                method: 'POST',
                body: { codigo, imagen: lienzoSolicitante.imagen() },
              });
              await mostrarAlerta(`Acta cerrada. Código ${cuerpo.codigo}.`, 'success');
              await cargar();
              navigate('/');
            })
          }
        >
          Firmar y cerrar
        </Button>
        <Button
          danger
          onClick={() =>
            void ejecutar(async () => {
              await api(`/api/actas/${id}/rechazar`, { method: 'POST', body: { codigo, motivo } });
              void mostrarAlerta('Firma rechazada. El caso volvió al técnico.', 'warning');
              await cargar();
            })
          }
        >
          No quedó resuelto
        </Button>
        <Button
          onClick={() =>
            void ejecutar(async () => {
              const cuerpo = await api<{ url: string; venceHoras?: number }>(`/api/actas/${id}/enlace`, {
                method: 'POST',
              });
              setEnlace(cuerpo.url);
              void mostrarAlerta(
                cuerpo.venceHoras
                  ? `Enlace de un solo uso, vence en ${cuerpo.venceHoras} horas.`
                  : 'Enlace de un solo uso creado.',
                'success',
              );
            })
          }
        >
          Enviar enlace para firmar en otro equipo
        </Button>
      </div>
      {enlace && (
        <p className="hoja-firma-ayuda">
          Enlace: <a href={enlace}>{enlace}</a>
        </p>
      )}
    </>
  ) : admiteFirma ? (
    <>
      <h3>{tituloSegunda}</h3>
      <div className="hoja-firma-espacio">Se habilita cuando firme el técnico</div>
    </>
  ) : (
    firmaRegistrada('SOLICITANTE', tituloSegunda)
  );

  return (
    <section>
      <div className="pagina-cabecera">
        <div>
          <h1>Acta de cierre{acta ? ` · ${acta.numero}` : ''}</h1>
          <p>
            {acta && (
              <>
                Estado: <strong>{ESTADO_ACTA[acta.estado] ?? acta.estado}</strong> · Versión {acta.version}
                {acta.ticket && (
                  <>
                    {' '}
                    · Ticket <Link to={`/tickets/${acta.ticket.id}`}>{acta.ticket.numero}</Link>
                  </>
                )}
                {acta.orden && <> · Orden {acta.orden.numero}</>}
                {acta.codigoVerificacion && <> · Código {acta.codigoVerificacion}</>}
              </>
            )}
          </p>
        </div>
        <div className="hoja-botones">
          {acta?.tienePdf && (
            <Button type="primary" href={`/api/actas/${id}/pdf`}>
              Descargar PDF
            </Button>
          )}
          <Link to="/actas">Volver a las actas</Link>
        </div>
      </div>

      {cargando && <Cargando texto="Cargando el acta…" />}
      {acta && (acta.estado === 'FIRMA_RECHAZADA' || acta.versionSiguiente || acta.puedeNuevaVersion) && (
        <article className="panel-tarjeta" style={{ marginBottom: 16 }}>
          <h2>{acta.estado === 'FIRMA_RECHAZADA' ? 'Firma rechazada' : 'Versión del acta'}</h2>
          {acta.motivoRechazo && <p>Motivo: {acta.motivoRechazo}</p>}
          {acta.versionSiguiente ? (
            <p>
              Ya existe una versión más reciente:{' '}
              <Link to={`/actas/${acta.versionSiguiente.id}`}>ver versión {acta.versionSiguiente.version}</Link>.
            </p>
          ) : acta.puedeNuevaVersion ? (
            <>
              <p>Cuando corrijas lo pedido, crea una versión nueva para volver a firmar.</p>
              <Button
                type="primary"
                onClick={() =>
                  setNueva({
                    diagnostico: acta.contenido.trabajo.diagnostico,
                    actividades: acta.contenido.trabajo.actividades,
                    repuestos: acta.contenido.trabajo.repuestos ?? '',
                    estadoFinal: acta.contenido.trabajo.estadoFinal,
                  })
                }
              >
                Crear versión nueva
              </Button>
            </>
          ) : (
            <p>El técnico del caso o un administrador puede crear una versión nueva mientras el caso siga abierto.</p>
          )}
        </article>
      )}
      {acta?.estado === 'PENDIENTE_DE_FIRMA' && acta.admiteFirma === false && (
        <article className="panel-tarjeta" style={{ marginBottom: 16 }}>
          <p>Esta acta todavía no se puede firmar. Pasa el caso a validación para continuar.</p>
        </article>
      )}
      <Modal
        open={Boolean(nueva)}
        centered
        title="Versión nueva del acta"
        onCancel={() => setNueva(null)}
        footer={[
          <Button key="no" onClick={() => setNueva(null)}>
            Cancelar
          </Button>,
          <Button key="si" type="primary" loading={creando} onClick={() => void crearVersion()}>
            Crear versión
          </Button>,
        ]}
      >
        {nueva && (
          <div style={{ display: 'grid', gap: 12 }}>
            {(
              [
                ['diagnostico', 'Motivo / diagnóstico', 2000],
                ['actividades', 'Acciones / solución aplicada', 2000],
                ['estadoFinal', 'Estado final', 200],
                ['repuestos', 'Repuestos (opcional)', 500],
              ] as const
            ).map(([campo, etiqueta, maximo]) => (
              <label key={campo} style={{ display: 'grid', gap: 6 }}>
                {etiqueta}
                <Input.TextArea
                  autoSize={{ minRows: maximo > 500 ? 2 : 1, maxRows: 6 }}
                  maxLength={maximo}
                  value={nueva[campo]}
                  onChange={(evento) => setNueva({ ...nueva, [campo]: evento.target.value })}
                />
              </label>
            ))}
          </div>
        )}
      </Modal>
      {acta && (
        <HojaActa contenido={acta.contenido} firmaTecnico={cuadroTecnico} firmaSolicitante={cuadroSolicitante} />
      )}
    </section>
  );
}
