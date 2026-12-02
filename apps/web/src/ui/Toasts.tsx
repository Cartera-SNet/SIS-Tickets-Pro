import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { tocarTimbreNotificacion } from './timbre';

export type AvisoToast = {
  id: string;
  titulo: string;
  cuerpo?: string;
  href?: string;
  tono?: 'normal' | 'aviso';
};

type ContextoToasts = {
  avisos: AvisoToast[];
  mostrar: (aviso: Omit<AvisoToast, 'id'> & { id?: string; silent?: boolean }) => void;
  quitar: (id: string) => void;
};

const Ctx = createContext<ContextoToasts | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [avisos, setAvisos] = useState<AvisoToast[]>([]);
  const navigate = useNavigate();

  const quitar = useCallback((id: string) => {
    setAvisos((actual) => actual.filter((item) => item.id !== id));
  }, []);

  const mostrar = useCallback(
    (aviso: Omit<AvisoToast, 'id'> & { id?: string; silent?: boolean }) => {
      const id = aviso.id ?? `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      setAvisos((actual) => {
        if (aviso.id && actual.some((item) => item.id === aviso.id)) {
          return actual;
        }
        return [
          {
            id,
            titulo: aviso.titulo,
            cuerpo: aviso.cuerpo,
            href: aviso.href,
            tono: aviso.tono ?? 'normal',
          },
          ...actual,
        ].slice(0, 5);
      });
      if (!aviso.silent) {
        tocarTimbreNotificacion();
      }
      window.setTimeout(() => quitar(id), 10000);
    },
    [quitar],
  );

  const valor = useMemo(() => ({ avisos, mostrar, quitar }), [avisos, mostrar, quitar]);

  return (
    <Ctx.Provider value={valor}>
      {children}
      <div className="toast-pila" aria-live="assertive">
        {avisos.map((aviso) => (
          <button
            key={aviso.id}
            type="button"
            className={`toast-aviso${aviso.tono === 'aviso' ? ' toast-aviso-alerta' : ''}`}
            onClick={() => {
              if (aviso.href) {
                navigate(aviso.href);
              }
              quitar(aviso.id);
            }}
          >
            <span className="toast-aviso-marca" aria-hidden="true" />
            <span className="toast-aviso-cuerpo">
              <strong>{aviso.titulo}</strong>
              {aviso.cuerpo ? <span>{aviso.cuerpo}</span> : null}
              <em>{aviso.href ? 'Clic para abrir' : aviso.tono === 'aviso' ? 'Revisa el formulario' : 'Aviso'}</em>
            </span>
          </button>
        ))}
      </div>
    </Ctx.Provider>
  );
}

export function useToasts() {
  const ctx = useContext(Ctx);
  if (!ctx) {
    throw new Error('useToasts requiere ToastProvider');
  }
  return ctx;
}
