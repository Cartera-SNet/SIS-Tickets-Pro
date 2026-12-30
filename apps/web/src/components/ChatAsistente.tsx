import { ArrowUpOutlined, CloseOutlined, DesktopOutlined, FileAddOutlined, PictureOutlined } from '@ant-design/icons';
import { Button, Input } from 'antd';
import { useEffect, useRef, useState } from 'react';
import { ErrorHttp, api } from '../api/http';
import { capturarPantalla, puedeCapturarPantalla } from '../lib/capturar-pantalla';
import { fotoComoJpeg } from '../lib/foto-evidencia';

type Burbuja = { id: string; lado: 'usuario' | 'agente'; texto: string; imagen?: string };

const SALUDO = 'Hola, soy ASIS. Cuéntame el problema del equipo, la red o una app básica (sin datos sensibles).';
const SALUDO_EXPERTO =
  'Hola, soy ASIS, tu asistente de TI. ¿Qué está pasando? No escribas contraseñas ni datos de pacientes.';

/** Ventana del asistente. Sigue montada al cerrarse para no perder la conversación. */
export function ChatAsistente({
  visible,
  esMesa,
  onCerrar,
  onSupervision,
}: {
  visible: boolean;
  esMesa: boolean;
  onCerrar: () => void;
  onSupervision: () => void;
}) {
  const [capacidades, setCapacidades] = useState({ ia: false, pantalla: false, foto: false });
  const [hilo, setHilo] = useState<Burbuja[]>([]);
  const [texto, setTexto] = useState('');
  const [foto, setFoto] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [capturando, setCapturando] = useState(false);
  const fin = useRef<HTMLDivElement>(null);
  const archivoFoto = useRef<HTMLInputElement>(null);

  useEffect(() => {
    api<{ ia: boolean; pantalla: boolean; foto: boolean }>('/api/agente/capacidades')
      .then((cuerpo) =>
        setCapacidades({ ia: cuerpo.ia === true, pantalla: cuerpo.pantalla === true, foto: cuerpo.foto === true }),
      )
      .catch(() => setCapacidades({ ia: false, pantalla: false, foto: false }));
  }, []);

  useEffect(() => {
    fin.current?.scrollIntoView({ block: 'nearest' });
  }, [hilo, foto, visible]);

  function agregar(lado: Burbuja['lado'], contenido: string, imagen?: string) {
    setHilo((actual) => [...actual, { id: `${lado}-${actual.length}-${Date.now()}`, lado, texto: contenido, imagen }]);
  }

  async function enviar(crearCaso = false) {
    const mensaje = texto.trim();
    if (enviando || (!crearCaso && !foto && mensaje.length < 2)) {
      return;
    }
    const imagen = crearCaso ? '' : foto;
    const historial = hilo.map((burbuja) => ({ lado: burbuja.lado, texto: burbuja.texto }));
    agregar('usuario', crearCaso ? mensaje || 'Abrir un caso' : mensaje || 'Mira la foto del fallo.', imagen || undefined);
    setTexto('');
    setFoto('');
    setEnviando(true);
    try {
      const cuerpo = await api<{ respuesta: string }>('/api/agente/web', {
        method: 'POST',
        body: { texto: mensaje, historial, imagen: imagen || undefined, crearCaso: crearCaso || undefined },
      });
      agregar('agente', cuerpo.respuesta || 'No recibí respuesta. Intenta otra vez.');
    } catch (error) {
      agregar('agente', error instanceof ErrorHttp ? error.message : 'No pude responder ahora. Intenta de nuevo en un momento.');
    } finally {
      setEnviando(false);
    }
  }

  async function mostrarPantalla() {
    setCapturando(true);
    try {
      setFoto(await capturarPantalla());
    } catch (error) {
      // Cancelar la ventana de permiso no es un error.
      if (!(error instanceof DOMException && error.name === 'NotAllowedError')) {
        agregar('agente', 'No pude tomar la foto de la pantalla. Descríbeme lo que ves.');
      }
    } finally {
      setCapturando(false);
    }
  }

  async function elegirFoto(archivo: File | undefined) {
    if (!archivo) return;
    try {
      setFoto(await fotoComoJpeg(archivo));
    } catch (error) {
      agregar('agente', error instanceof Error ? error.message : 'No pude leer la foto. Descríbeme lo que ves.');
    }
  }

  if (!visible) {
    return null;
  }

  const burbujas: Burbuja[] = [{ id: 'saludo', lado: 'agente', texto: capacidades.ia ? SALUDO_EXPERTO : SALUDO }, ...hilo];

  return (
    <aside
      className={`chat-flotante${capacidades.ia ? ' chat-experto' : ''}`}
      style={capturando ? { visibility: 'hidden' } : undefined}
      aria-label="Asistente"
    >
      <header>
        <div>
          <strong>ASIS</strong>
        </div>
        <Button type="text" aria-label="Cerrar asistente" icon={<CloseOutlined />} onClick={onCerrar} />
      </header>
      <div className="chat-flotante-cuerpo chat-flotante-hilo">
        {burbujas.map((burbuja) => (
          <div key={burbuja.id} className={`fab-burbuja ${burbuja.lado}`}>
            {burbuja.imagen && <img src={burbuja.imagen} alt="Foto que enviaste" />}
            {burbuja.texto}
          </div>
        ))}
        {enviando && <div className="fab-burbuja agente">Escribiendo…</div>}
        <div ref={fin} />
      </div>
      <div className="chat-flotante-composer">
        {foto && (
          <div className="chat-foto">
            <img src={foto} alt="Foto del fallo, aún sin enviar" />
            <p>Aún no se ha enviado. Revisa que se vea el fallo y que no aparezcan datos de pacientes, contraseñas ni documentos.</p>
            <Button size="small" onClick={() => setFoto('')}>
              Quitar la foto
            </Button>
          </div>
        )}
        <div className="chat-caja">
          <Input.TextArea
            variant="borderless"
            autoSize={{ minRows: 1, maxRows: 4 }}
            value={texto}
            onChange={(evento) => setTexto(evento.target.value)}
            placeholder="Escribe tu consulta"
            onPressEnter={(evento) => {
              if (!evento.shiftKey) {
                evento.preventDefault();
                void enviar();
              }
            }}
          />
          <div className="chat-caja-barra">
            {capacidades.foto && (
              <>
                <input
                  ref={archivoFoto}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  hidden
                  onChange={(evento) => {
                    const archivo = evento.target.files?.[0];
                    evento.target.value = '';
                    void elegirFoto(archivo);
                  }}
                />
                <Button
                  size="small"
                  shape="round"
                  icon={<PictureOutlined />}
                  disabled={enviando}
                  onClick={() => archivoFoto.current?.click()}
                >
                  Foto
                </Button>
              </>
            )}
            {capacidades.ia && capacidades.pantalla && puedeCapturarPantalla() && (
              <Button size="small" shape="round" icon={<DesktopOutlined />} disabled={enviando} onClick={() => void mostrarPantalla()}>
                Mi pantalla
              </Button>
            )}
            {capacidades.ia && (
              <Button
                size="small"
                shape="round"
                icon={<FileAddOutlined />}
                disabled={enviando || (hilo.length === 0 && texto.trim().length < 2)}
                onClick={() => void enviar(true)}
              >
                Abrir caso
              </Button>
            )}
            <span className="chat-caja-espacio" />
            <Button
              type="primary"
              shape="circle"
              aria-label={foto ? 'Enviar con la foto' : 'Enviar'}
              icon={<ArrowUpOutlined />}
              loading={enviando}
              onClick={() => void enviar()}
            />
          </div>
        </div>
        {esMesa && (
          <Button type="link" size="small" onClick={onSupervision}>
            Ver supervisión
          </Button>
        )}
      </div>
    </aside>
  );
}
