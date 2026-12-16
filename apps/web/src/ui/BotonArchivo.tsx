import { PaperClipOutlined, UploadOutlined } from '@ant-design/icons';
import { Button } from 'antd';
import { useRef, type ReactNode } from 'react';

type Props = {
  /** Texto del botón. */
  texto: string;
  /** Tipos que acepta el selector de archivos (p. ej. «.xlsx,.csv» o «image/*»). */
  accept?: string;
  ariaLabel?: string;
  icono?: ReactNode;
  tamano?: 'small' | 'middle';
  disabled?: boolean;
  /** Nombre del archivo ya elegido, para mostrarlo junto al botón. */
  nombre?: string | null;
  onArchivo: (archivo: File) => void;
};

/**
 * Botón para elegir un archivo con el estilo del programa. Reemplaza al selector nativo del navegador
 * («Seleccionar archivo / Sin archivos seleccionados»), que no se parece al resto de los botones.
 */
export function BotonArchivo({
  texto,
  accept,
  ariaLabel,
  icono,
  tamano = 'middle',
  disabled,
  nombre,
  onArchivo,
}: Props) {
  const entrada = useRef<HTMLInputElement>(null);
  return (
    <span className="selector-archivo">
      <Button
        size={tamano}
        icon={icono ?? <UploadOutlined />}
        disabled={disabled}
        onClick={() => entrada.current?.click()}
      >
        {texto}
      </Button>
      {nombre ? (
        <span className="selector-archivo-nombre" title={nombre}>
          <PaperClipOutlined aria-hidden /> {nombre}
        </span>
      ) : null}
      <input
        ref={entrada}
        type="file"
        className="selector-archivo-entrada"
        accept={accept}
        aria-label={ariaLabel ?? texto}
        tabIndex={-1}
        disabled={disabled}
        onChange={(evento) => {
          const archivo = evento.target.files?.[0];
          if (archivo) onArchivo(archivo);
          evento.target.value = '';
        }}
      />
    </span>
  );
}
