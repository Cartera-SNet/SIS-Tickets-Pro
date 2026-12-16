import { Select } from 'antd';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api, type Sesion } from '../api/http';
import { etiquetaEmpresa } from './empresa';

export type EmpresaOpcion = {
  /** Identifica la opción: la sede (administrador del grupo) o «servidor|código» (técnico). */
  id: string;
  sedeId?: string;
  nombre: string;
  codigo?: string | null;
  codigoEsculapio?: string | null;
  /** Código de la empresa de Esculapio (p. ej. C30 o CCSO); vacío si la opción es una sede. */
  cod?: string | null;
  servidor?: string | null;
};

type Valor = {
  /** Empresas entre las que la persona puede cambiar su vista (vacío = una sola, fija). */
  opciones: EmpresaOpcion[];
  /** Sede de la empresa activa; vacío = todas. */
  sedeId: string;
  /** Código de la empresa de Esculapio activa (C30, CCSO…); vacío si no se eligió una en particular. */
  empresaCod: string;
  cambiar: (clave: string) => void;
};

const CLAVE = 'sis-empresa-activa:';
const Contexto = createContext<Valor>({ opciones: [], sedeId: '', empresaCod: '', cambiar: () => undefined });

/** Empresa activa de la persona: filtra lo que ve en Inicio, Tickets y Asignación. Se recuerda por persona. */
export function EmpresaActivaProvider({ sesion, children }: { sesion: Sesion | null; children: ReactNode }) {
  const [opciones, setOpciones] = useState<EmpresaOpcion[]>([]);
  const [clave, setClave] = useState('');
  const usuarioId = sesion?.id;
  // Solo el administrador del grupo ve todas las empresas; el de una empresa externa ve únicamente la suya.
  const esAdministrador = sesion?.rol === 'ADMINISTRADOR' && !sesion.externa;

  useEffect(() => {
    if (!usuarioId) return;
    // El administrador siempre ve todas las empresas: no hay nada que elegir.
    if (esAdministrador) {
      setOpciones([]);
      setClave('');
      return;
    }
    let vivo = true;
    api<EmpresaOpcion[]>('/api/catalogos/empresas-activas')
      .then((lista) => {
        if (!vivo) return;
        setOpciones(lista);
        let guardada = '';
        try {
          guardada = window.localStorage.getItem(CLAVE + usuarioId) ?? '';
        } catch {
          // Sin almacenamiento: queda en «todas».
        }
        setClave(lista.length > 1 && lista.some((fila) => fila.id === guardada) ? guardada : '');
      })
      .catch(() => setOpciones([]));
    return () => {
      vivo = false;
    };
  }, [usuarioId, esAdministrador]);

  const cambiar = useCallback(
    (nuevo: string) => {
      setClave(nuevo);
      if (!usuarioId) return;
      try {
        if (nuevo) window.localStorage.setItem(CLAVE + usuarioId, nuevo);
        else window.localStorage.removeItem(CLAVE + usuarioId);
      } catch {
        // Sin almacenamiento: no se recuerda.
      }
    },
    [usuarioId],
  );

  const valor = useMemo(() => {
    const elegida = opciones.find((fila) => fila.id === clave);
    return { opciones, sedeId: elegida ? (elegida.sedeId ?? elegida.id) : '', empresaCod: elegida?.cod ?? '', cambiar };
  }, [opciones, clave, cambiar]);
  return <Contexto.Provider value={valor}>{children}</Contexto.Provider>;
}

export function useEmpresaActiva(): Valor {
  return useContext(Contexto);
}

/** Texto de la opción «todas»: el administrador ve todas; el técnico, las suyas. */
export function textoTodas(rol: string | undefined): string {
  return rol === 'ADMINISTRADOR' ? 'Todas las empresas' : 'Todas mis empresas';
}

/** Lista para cambiar de empresa. No sale si la persona solo tiene una. */
export function SelectorEmpresaActiva({ rol, className }: { rol?: string; className?: string }) {
  const { opciones, sedeId, empresaCod, cambiar } = useEmpresaActiva();
  if (opciones.length < 2) return null;
  const valorElegido =
    opciones.find((fila) => (fila.sedeId ?? fila.id) === sedeId && (fila.cod ?? '') === empresaCod)?.id ?? '';
  return (
    <Select
      className={className ?? 'selector-empresa'}
      size="small"
      variant="borderless"
      value={valorElegido}
      onChange={cambiar}
      aria-label="Empresa activa"
      popupMatchSelectWidth={false}
      options={[
        { value: '', label: textoTodas(rol) },
        ...opciones.map((fila) => ({
          value: fila.id,
          label: etiquetaEmpresa({
            sedeNombre: fila.nombre,
            sedeCodigo: fila.cod ?? fila.codigoEsculapio ?? fila.codigo,
          }),
        })),
      ]}
    />
  );
}
