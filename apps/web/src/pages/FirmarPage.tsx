import { Button, Input } from 'antd';
import { useEffect, useState } from 'react';
import { useAlerta } from '../ui/alerta';
import { useNavigate, useParams } from 'react-router-dom';
import { HojaActa, type ContenidoActa } from '../components/HojaActa';
import { useLienzoFirma } from '../components/LienzoFirma';

type Vista = { numero: string; version: number; contenido: ContenidoActa; tecnicoFirmo?: boolean };

export function FirmarPage() {
  const { token = '' } = useParams();
  const navigate = useNavigate();
  const [vista, setVista] = useState<Vista | null>(null);
  const [motivo, setMotivo] = useState('');
  const alertar = useAlerta();
  const lienzo = useLienzoFirma(true);

  useEffect(() => {
    fetch(`/api/publico/firmar/${token}`)
      .then(async (respuesta) => {
        if (!respuesta.ok) {
          throw new Error('El enlace ya no sirve.');
        }
        return respuesta.json() as Promise<Vista>;
      })
      .then(setVista)
      .catch((error: unknown) => alertar(error instanceof Error ? error.message : 'No se abrió el acta.', 'error'));
  }, [token, alertar]);

  async function enviar(ruta: string, body: object) {
    const respuesta = await fetch(ruta, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const cuerpo = (await respuesta.json()) as { error?: { message?: string }; codigo?: string };
    if (!respuesta.ok) {
      alertar(cuerpo.error?.message ?? 'No se pudo registrar.', 'error');
      return;
    }
    alertar(cuerpo.codigo ? `Firmada. Código ${cuerpo.codigo}.` : 'Quedó registrado. El enlace ya no sirve.', 'success');
    window.setTimeout(() => navigate('/'), 800);
  }

  return (
    <main style={{ padding: 16 }}>
      <p style={{ textAlign: 'center' }}>
        Revisa el acta y firma al final. Este enlace sirve una sola vez y no pide tu contraseña.
      </p>
      {vista && (
        <HojaActa
          contenido={vista.contenido}
          firmaTecnico={
            <>
              <h3>Firma del técnico</h3>
              <div className="hoja-firma-espacio">{vista.tecnicoFirmo === false ? 'Aún no ha firmado' : 'El técnico ya firmó'}</div>
            </>
          }
          firmaSolicitante={
            <>
              <h3>Tu firma</h3>
              <canvas ref={lienzo.ref} className="hoja-firma-espacio" width={600} height={200} aria-label="Lienzo de tu firma" />
              <p className="hoja-firma-ayuda">Firma con el dedo o el ratón dentro del recuadro.</p>
              <div className="hoja-botones">
                <Button type="primary" onClick={() => void enviar(`/api/publico/firmar/${token}`, { imagen: lienzo.imagen() })}>
                  Firmar
                </Button>
                <Button onClick={lienzo.limpiar}>Limpiar</Button>
              </div>
              <Input.TextArea
                value={motivo}
                onChange={(evento) => setMotivo(evento.target.value)}
                placeholder="Si no quedó resuelto, escribe aquí el motivo"
                rows={2}
              />
              <div className="hoja-botones">
                <Button danger onClick={() => void enviar(`/api/publico/firmar/${token}/rechazar`, { motivo })}>
                  No quedó resuelto
                </Button>
              </div>
            </>
          }
        />
      )}
    </main>
  );
}
