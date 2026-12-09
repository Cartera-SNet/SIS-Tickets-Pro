import { Button, Input } from 'antd';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ErrorHttp, api } from '../api/http';
import { mostrarAlerta } from '../ui/alerta';

type ActaDetalle = {
  id: string;
  numero: string;
  version: number;
  estado: string;
  codigoVerificacion: string | null;
  tienePdf: boolean;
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
  }[];
};

const ETIQUETA_ESTADO: Record<string, string> = {
  PENDIENTE_DE_FIRMA: 'Pendiente de firma',
  CERRADO_CON_ACTA: 'Cerrada con acta',
  CERRADO_SIN_FIRMA: 'Cerrada sin firma',
  RECHAZADA: 'Rechazada',
};

function useLienzoFirma(habilitado: boolean) {
  const ref = useRef<HTMLCanvasElement>(null);

  const limpiar = useCallback(() => {
    const canvas = ref.current;
    const contexto = canvas?.getContext('2d');
    if (!canvas || !contexto) {
      return;
    }
    contexto.fillStyle = '#ffffff';
    contexto.fillRect(0, 0, canvas.width, canvas.height);
    contexto.beginPath();
  }, []);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) {
      return;
    }
    const contexto = canvas.getContext('2d');
    if (!contexto) {
      return;
    }
    contexto.fillStyle = '#ffffff';
    contexto.fillRect(0, 0, canvas.width, canvas.height);
    contexto.strokeStyle = '#111111';
    contexto.lineWidth = 2;
    let activo = false;
    const punto = (evento: PointerEvent) => {
      const recta = canvas.getBoundingClientRect();
      return { x: evento.clientX - recta.left, y: evento.clientY - recta.top };
    };
    const empezar = (evento: PointerEvent) => {
      if (!habilitado) {
        return;
      }
      activo = true;
      const p = punto(evento);
      contexto.beginPath();
      contexto.moveTo(p.x, p.y);
    };
    const mover = (evento: PointerEvent) => {
      if (!activo || !habilitado) {
        return;
      }
      const p = punto(evento);
      contexto.lineTo(p.x, p.y);
      contexto.stroke();
    };
    const soltar = () => {
      activo = false;
    };
    canvas.addEventListener('pointerdown', empezar);
    canvas.addEventListener('pointermove', mover);
    canvas.addEventListener('pointerup', soltar);
    canvas.addEventListener('pointerleave', soltar);
    return () => {
      canvas.removeEventListener('pointerdown', empezar);
      canvas.removeEventListener('pointermove', mover);
      canvas.removeEventListener('pointerup', soltar);
      canvas.removeEventListener('pointerleave', soltar);
    };
  }, [habilitado]);

  const imagen = useCallback(() => ref.current?.toDataURL('image/png'), []);

  return { ref, limpiar, imagen };
}

export function ActaDetallePage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const [acta, setActa] = useState<ActaDetalle | null>(null);
  const [cargando, setCargando] = useState(true);
  const [codigo, setCodigo] = useState('');
  const [motivo, setMotivo] = useState('');
  const [enlace, setEnlace] = useState('');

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
    void cargar();
  }, [cargar]);

  const admiteFirma = acta?.estado === 'PENDIENTE_DE_FIRMA';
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

  return (
    <section>
      <div className="pagina-cabecera">
        <div>
          <h1>
            Firma presencial del acta{acta ? ` · ${acta.numero}` : ''}
          </h1>
          <p>
            Opción A: el técnico firma primero; el solicitante confirma con el código de WhatsApp (5 min).
            {acta && (
              <>
                {' '}
                · Estado: <strong>{ETIQUETA_ESTADO[acta.estado] ?? acta.estado}</strong>
                {acta.ticket && (
                  <>
                    {' '}
                    · Ticket <Link to={`/tickets/${acta.ticket.id}`}>{acta.ticket.numero}</Link>
                  </>
                )}
                {acta.orden && <> · Orden {acta.orden.numero}</>}
              </>
            )}
          </p>
        </div>
        <Link to="/actas">Volver a las actas</Link>
      </div>

      {cargando && <p>Cargando acta…</p>}
      {!cargando && acta && !admiteFirma && (
        <div className="info-discreta">
          Esta acta está en estado <strong>{ETIQUETA_ESTADO[acta.estado] ?? acta.estado}</strong> y ya no admite
          firmas.
          {acta.codigoVerificacion ? ` Código de verificación: ${acta.codigoVerificacion}.` : ''}
        </div>
      )}

      <div className="detalle-dos">
        <article className="panel-tarjeta">
          <h2>Paso 1 · técnico</h2>
          <p>
            {tecnicoFirmo
              ? 'El técnico ya firmó esta acta. Ahora pide el código de WhatsApp o crea el enlace para el solicitante.'
              : 'Firma con tu sesión. Sin esta firma no se pasa al solicitante.'}
          </p>
          <canvas
            ref={lienzoTecnico.ref}
            className="firma-lienzo"
            width={420}
            height={140}
            aria-label="Lienzo de firma del técnico"
            style={!puedeFirmarTecnico ? { opacity: 0.55, pointerEvents: 'none' } : undefined}
          />
          <div className="filtros-fila" style={{ marginTop: 12 }}>
            <Button onClick={lienzoTecnico.limpiar} disabled={!puedeFirmarTecnico}>
              Limpiar firma
            </Button>
            <Button
              type="primary"
              disabled={!puedeFirmarTecnico}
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
            <Button
              disabled={!puedeFirmarSolicitante}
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
              Pedir código WhatsApp
            </Button>
            <Button
              disabled={!puedeFirmarSolicitante}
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
              Crear enlace (opción B)
            </Button>
          </div>
        </article>

        <article className="panel-tarjeta">
          <h2>Paso 2 · solicitante</h2>
          <p>
            {puedeFirmarSolicitante
              ? 'En el mismo dispositivo. El código prueba la identidad; la traza sola no basta.'
              : !admiteFirma && acta
                ? 'Esta acta ya fue cerrada.'
                : 'Se habilita cuando el técnico firme en el Paso 1.'}
          </p>
          <canvas
            ref={lienzoSolicitante.ref}
            className="firma-lienzo"
            width={420}
            height={140}
            aria-label="Lienzo de firma del solicitante"
            style={!puedeFirmarSolicitante ? { opacity: 0.55, pointerEvents: 'none' } : undefined}
          />
          <div className="filtros-fila" style={{ marginTop: 12, marginBottom: 12 }}>
            <Button onClick={lienzoSolicitante.limpiar} disabled={!puedeFirmarSolicitante}>
              Limpiar firma
            </Button>
          </div>
          <Input
            style={{ maxWidth: 220, marginBottom: 12 }}
            value={codigo}
            onChange={(evento) => setCodigo(evento.target.value)}
            placeholder="Código de 6 dígitos"
            maxLength={6}
            disabled={!puedeFirmarSolicitante}
          />
          <Input.TextArea
            value={motivo}
            onChange={(evento) => setMotivo(evento.target.value)}
            placeholder="Observaciones o motivo si no quedó resuelto"
            rows={3}
            style={{ marginBottom: 12 }}
            disabled={!puedeFirmarSolicitante}
          />
          <div className="filtros-fila">
            <Button
              type="primary"
              disabled={!puedeFirmarSolicitante}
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
              disabled={!puedeFirmarSolicitante}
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
          </div>
          {enlace && (
            <p style={{ marginTop: 12 }}>
              Enlace: <a href={enlace}>{enlace}</a>
            </p>
          )}
          {acta?.tienePdf && (
            <p style={{ marginTop: 12 }}>
              <a href={`/api/actas/${id}/pdf`}>Descargar PDF</a>
            </p>
          )}
        </article>
      </div>
    </section>
  );
}
