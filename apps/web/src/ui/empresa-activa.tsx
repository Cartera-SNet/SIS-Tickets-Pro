import { Select } from 'antd';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api, type Sesion } from '../api/http';
import { etiquetaEmpresa } from './empresa';

export type EmpresaOpcion = { id: string; nombre: string; codigo?: string | null; codigoEsculapio?: string | null };

type Valor = {
  /** Empresas entre las que la persona puede cambiar su vista (vacío = una sola, fija). */
  opciones: EmpresaOpcion[];
  /** Empresa activa; vacío = todas. */
  sedeId: string;
  cambiar: (sedeId: string) => void;
};

const CLAVE = 'sis-empresa-activa:';
const Contexto = createContext<Valor>({ opciones: [], sedeId: '', cambiar: () => undefined });

/** Empresa activa de la persona: filtra lo que ve en Inicio, Tickets y Asignación. Se recuerda por persona. */
export function EmpresaActivaProvider({ sesion, children }: { sesion: Sesion | null; children: ReactNode }) {
  const [opciones, setOpciones] = useState<EmpresaOpcion[]>([]);
  const [sedeId, setSedeId] = useState('');
  const usuarioId = sesion?.id;

  useEffect(() => {
    if (!usuarioId) return;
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
        setSedeId(lista.length > 1 && lista.some((fila) => fila.id === guardada) ? guardada : '');
      })
      .catch(() => setOpciones([]));
    return () => {
      vivo = false;
    };
  }, [usuarioId]);

  const cambiar = useCallback(
    (nuevo: string) => {
      setSedeId(nuevo);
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

  const valor = useMemo(() => ({ opciones, sedeId, cambiar }), [opciones, sedeId, cambiar]);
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
  const { opciones, sedeId, cambiar } = useEmpresaActiva();
  if (opciones.length < 2) return null;
  return (
    <Select
      className={className ?? 'selector-empresa'}
      size="small"
      variant="borderless"
      value={sedeId}
      onChange={cambiar}
      aria-label="Empresa activa"
      popupMatchSelectWidth={false}
      options={[
        { value: '', label: textoTodas(rol) },
        ...opciones.map((fila) => ({
          value: fila.id,
          label: etiquetaEmpresa({ sedeNombre: fila.nombre, sedeCodigo: fila.codigoEsculapio ?? fila.codigo }),
        })),
      ]}
    />
  );
}
