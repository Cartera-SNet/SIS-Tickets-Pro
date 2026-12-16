/** Filas de relleno que se muestran mientras llega la información (se ven como la tabla real). */
export function TablaCargando({ columnas, filas = 5 }: { columnas: number; filas?: number }) {
  return (
    <div className="tabla-cargando" role="status" aria-label="Cargando">
      {Array.from({ length: filas }, (_, fila) => (
        <div key={fila} className="tabla-cargando-fila" style={{ gridTemplateColumns: `repeat(${columnas}, 1fr)` }}>
          {Array.from({ length: columnas }, (_, columna) => (
            <span key={columna} className="esqueleto" />
          ))}
        </div>
      ))}
    </div>
  );
}
