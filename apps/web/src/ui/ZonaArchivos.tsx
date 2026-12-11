import {
  CheckCircleFilled,
  CloseOutlined,
  CloudUploadOutlined,
  FilePdfOutlined,
  FileTextOutlined,
  FolderOpenOutlined,
} from '@ant-design/icons';
import { useEffect, useRef, useState, type DragEvent } from 'react';
import { useAlerta } from './alerta';

export const MAX_ARCHIVOS = 5;
export const MAX_MB = 5;
const ACEPTADOS = '.png,.jpg,.jpeg,.webp,.pdf,.txt';
const EXTENSIONES = /\.(png|jpe?g|webp|pdf|txt)$/i;

export function tamanoLegible(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

type Props = {
  /** Recibe solo los archivos que sí sirven (tipo y peso correctos). */
  alElegir: (archivos: File[]) => void;
  /** Cuántos archivos más se pueden agregar. */
  cupo?: number;
  multiple?: boolean;
  ocupado?: boolean;
  compacta?: boolean;
};

/** Zona para soltar o examinar archivos. Valida tipo y peso antes de entregarlos. */
export function ZonaArchivos({ alElegir, cupo = MAX_ARCHIVOS, multiple = true, ocupado = false, compacta = false }: Props) {
  const entrada = useRef<HTMLInputElement>(null);
  const alertar = useAlerta();
  const [arrastrando, setArrastrando] = useState(false);

  function recibir(lista: FileList | File[] | null) {
    const todos = Array.from(lista ?? []);
    if (todos.length === 0) return;
    const buenos: File[] = [];
    for (const archivo of todos) {
      if (!EXTENSIONES.test(archivo.name)) {
        alertar(`«${archivo.name}» no es un tipo permitido. Usa imágenes, PDF o texto.`);
      } else if (archivo.size > MAX_MB * 1024 * 1024) {
        alertar(`«${archivo.name}» pesa más de ${MAX_MB} MB.`);
      } else {
        buenos.push(archivo);
      }
    }
    if (cupo <= 0) {
      alertar(`Máximo ${MAX_ARCHIVOS} archivos.`);
      return;
    }
    if (buenos.length > cupo) {
      alertar(`Máximo ${MAX_ARCHIVOS} archivos.`);
    }
    const aceptados = (multiple ? buenos : buenos.slice(0, 1)).slice(0, cupo);
    if (aceptados.length > 0) alElegir(aceptados);
  }

  function soltar(evento: DragEvent<HTMLDivElement>) {
    evento.preventDefault();
    setArrastrando(false);
    if (!ocupado) recibir(evento.dataTransfer.files);
  }

  return (
    <div
      className={`zona-archivos${arrastrando ? ' arrastrando' : ''}${compacta ? ' compacta' : ''}`}
      onDragOver={(evento) => {
        evento.preventDefault();
        setArrastrando(true);
      }}
      onDragLeave={() => setArrastrando(false)}
      onDrop={soltar}
    >
      <span className="zona-icono" aria-hidden="true">
        <CloudUploadOutlined />
      </span>
      <div className="zona-texto">
        <strong>{multiple ? 'Arrastra tus archivos aquí' : 'Arrastra tu archivo aquí'}</strong>
        <span>o selecciona desde tu equipo</span>
        <button type="button" className="zona-boton" disabled={ocupado} onClick={() => entrada.current?.click()}>
          <FolderOpenOutlined /> Examinar
        </button>
        <small>
          Imágenes o PDF · {multiple ? `Máximo ${MAX_ARCHIVOS} · ` : ''}
          {MAX_MB} MB cada uno
        </small>
      </div>
      <input
        ref={entrada}
        type="file"
        aria-label="Evidencia"
        className="zona-input"
        accept={ACEPTADOS}
        multiple={multiple}
        tabIndex={-1}
        onChange={(evento) => {
          recibir(evento.target.files);
          evento.target.value = '';
        }}
      />
    </div>
  );
}

function Miniatura({ archivo }: { archivo: File }) {
  const [url, setUrl] = useState<string | null>(null);
  const esImagen = archivo.type.startsWith('image/');
  useEffect(() => {
    if (!esImagen) return undefined;
    const direccion = URL.createObjectURL(archivo);
    setUrl(direccion);
    return () => URL.revokeObjectURL(direccion);
  }, [archivo, esImagen]);
  if (esImagen && url) return <img className="archivo-mini" src={url} alt="" />;
  const esPdf = /\.pdf$/i.test(archivo.name);
  return (
    <span className={`archivo-mini archivo-mini-icono${esPdf ? ' pdf' : ''}`} aria-hidden="true">
      {esPdf ? <FilePdfOutlined /> : <FileTextOutlined />}
    </span>
  );
}

/** Lista de archivos elegidos y todavía no enviados. */
export function ListaArchivosElegidos({ archivos, alQuitar }: { archivos: File[]; alQuitar: (indice: number) => void }) {
  if (archivos.length === 0) return null;
  return (
    <ul className="archivos-elegidos">
      {archivos.map((archivo, indice) => (
        <li key={`${archivo.name}-${archivo.size}-${indice}`}>
          <Miniatura archivo={archivo} />
          <div className="archivo-datos">
            <strong title={archivo.name}>{archivo.name}</strong>
            <small>{tamanoLegible(archivo.size)}</small>
          </div>
          <span className="archivo-listo">
            <CheckCircleFilled /> Listo
          </span>
          <button type="button" className="archivo-quitar" aria-label={`Quitar ${archivo.name}`} onClick={() => alQuitar(indice)}>
            <CloseOutlined />
          </button>
        </li>
      ))}
    </ul>
  );
}
