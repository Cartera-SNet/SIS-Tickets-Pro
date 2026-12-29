import { Pagination } from 'antd';

/** Pie de tabla con el rango que se ve y los números de página. */
export function PiePaginas({
  pagina,
  porPagina,
  total,
  alCambiar,
}: {
  pagina: number;
  porPagina: number;
  total: number;
  alCambiar: (pagina: number) => void;
}) {
  if (total === 0) return null;
  const desde = (pagina - 1) * porPagina;
  return (
    <footer className="tabla-pie pie-paginas">
      <span>
        Mostrando {desde + 1} - {Math.min(desde + porPagina, total)} de {total}
      </span>
      <Pagination
        current={pagina}
        pageSize={porPagina}
        total={total}
        showSizeChanger={false}
        hideOnSinglePage
        onChange={alCambiar}
      />
    </footer>
  );
}
