import { Modal } from 'antd';
import { useRef, useState } from 'react';

export type EmpresaOpcion = { servidor: string; cod: string; nombre: string };
export type EmpresaElegida = { empresaServidor: string; empresaCod: string };

type Pedido = {
  ticket: string;
  tecnico: string;
  empresas: EmpresaOpcion[];
  sugerida: string | null;
};

/** Texto de una empresa: «C30 - Fundacion Campbell». */
export function etiquetaEmpresa(empresa: { cod: string; nombre: string }): string {
  return empresa.nombre && empresa.nombre !== empresa.cod ? `${empresa.cod} - ${empresa.nombre}` : empresa.cod;
}

/**
 * Ventana para elegir la empresa del ticket cuando el técnico atiende varias y ninguna es la del ticket.
 * `elegir()` devuelve:
 *  - `{}` si no hay nada que elegir (el técnico tiene 0 o 1 empresa): se asigna sin preguntar;
 *  - `{ empresaServidor, empresaCod }` con lo elegido;
 *  - `null` si la persona cancela.
 */
export function useElegirEmpresa() {
  const [pedido, setPedido] = useState<Pedido | null>(null);
  const [marcada, setMarcada] = useState<string | null>(null);
  const resolver = useRef<((valor: EmpresaElegida | Record<string, never> | null) => void) | null>(null);

  function elegir(datos: Pedido): Promise<EmpresaElegida | Record<string, never> | null> {
    if (datos.empresas.length < 2) return Promise.resolve({});
    // Si el técnico atiende la empresa del ticket, no hay nada que preguntar.
    const delTicket = datos.empresas.find((empresa) => empresa.cod === datos.sugerida);
    if (delTicket) return Promise.resolve({ empresaServidor: delTicket.servidor, empresaCod: delTicket.cod });
    setMarcada(null);
    setPedido(datos);
    return new Promise((resolve) => {
      resolver.current = resolve;
    });
  }

  function cerrar(valor: EmpresaElegida | null) {
    resolver.current?.(valor);
    resolver.current = null;
    setPedido(null);
  }

  const elegida = pedido?.empresas.find((empresa) => `${empresa.servidor}|${empresa.cod}` === marcada);

  const ventana = (
    <Modal
      open={pedido !== null}
      centered
      title="¿Para qué empresa es este ticket?"
      okText="Asignar"
      cancelText="Cancelar"
      okButtonProps={{ disabled: !elegida }}
      onOk={() => elegida && cerrar({ empresaServidor: elegida.servidor, empresaCod: elegida.cod })}
      onCancel={() => cerrar(null)}
      destroyOnHidden
    >
      <div className="modal-form elegir-empresa">
        <p>
          {pedido?.tecnico} atiende varias empresas. No atiende la empresa de {pedido?.ticket}. Elige para cuál lo va a
          atender.
        </p>
        <div className="elegir-empresa-lista" role="radiogroup" aria-label="Empresa del ticket">
          {pedido?.empresas.map((empresa) => {
            const clave = `${empresa.servidor}|${empresa.cod}`;
            return (
              <button
                key={clave}
                type="button"
                role="radio"
                aria-checked={marcada === clave}
                className={marcada === clave ? 'elegir-empresa-opcion activa' : 'elegir-empresa-opcion'}
                onClick={() => setMarcada(clave)}
              >
                <strong>{empresa.cod}</strong>
                <span>{empresa.nombre !== empresa.cod ? empresa.nombre : ''}</span>
              </button>
            );
          })}
        </div>
      </div>
    </Modal>
  );
  return { elegir, ventana };
}
