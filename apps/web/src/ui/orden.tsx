import { useCallback, useMemo, useState, type ReactNode } from 'react';

type Valor = string | number;

/**
 * Ordenar una tabla al pulsar el título de una columna: primer clic de menor a mayor, segundo de mayor a menor,
 * tercero vuelve al orden original.
 */
export function useOrdenTabla<T>(filas: T[], valores: Record<string, (fila: T) => Valor | null | undefined>) {
  const [orden, setOrden] = useState<{ columna: string; sentido: 1 | -1 } | null>(null);

  const ordenadas = useMemo(() => {
    const leer = orden ? valores[orden.columna] : undefined;
    if (!orden || !leer) return filas;
    const normal = (fila: T): Valor => {
      const valor = leer(fila);
      return typeof valor === 'string' ? valor.toLowerCase() : (valor ?? '');
    };
    return [...filas].sort((a, b) => {
      const x = normal(a);
      const y = normal(b);
      return (x < y ? -1 : x > y ? 1 : 0) * orden.sentido;
    });
    // `valores` se arma en cada vuelta; solo importa cuál columna y sentido están elegidos.
  }, [filas, orden]);

  const pulsar = useCallback((columna: string) => {
    setOrden((actual) =>
      actual?.columna !== columna ? { columna, sentido: 1 } : actual.sentido === 1 ? { columna, sentido: -1 } : null,
    );
  }, []);

  /** Título de columna que se puede pulsar (con su flecha). */
  const titulo = (columna: string, texto: ReactNode) => {
    const activo = orden?.columna === columna;
    return (
      <th aria-sort={activo ? (orden?.sentido === 1 ? 'ascending' : 'descending') : 'none'}>
        <button type="button" className="th-orden" onClick={() => pulsar(columna)}>
          {texto}
          <span className="th-flecha" aria-hidden="true">
            {activo ? (orden?.sentido === 1 ? '▲' : '▼') : '↕'}
          </span>
        </button>
      </th>
    );
  };

  return { ordenadas, titulo };
}
