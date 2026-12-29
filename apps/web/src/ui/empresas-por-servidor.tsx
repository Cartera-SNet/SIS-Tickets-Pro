import type { SelectProps } from 'antd';
import { etiquetaEmpresaConSede } from './empresa';

export type EmpresaDeLista = {
  value: string;
  servidor?: string | null;
  cod?: string | null;
  nombre: string;
  /** Sede o nombre comercial (Malambo, Soledad…). */
  sede?: string | null;
};
type Opcion = { value: string; label: string; servidor: string; corto: string; title: string };
type Grupo = { key: string; label: React.ReactNode; servidor: string; options: Opcion[] };

/** Esculapio da algunos nombres sin tilde o con un añadido que a la persona no le dice nada. */
const NOMBRES: Record<string, string> = {
  Bahia: 'Bahía',
  Baru: 'Barú',
  Monteria: 'Montería',
  'Maria Reina SNet': 'Maria Reina',
};
const SIN_SERVIDOR = 'Otras empresas';

export function nombreServidor(servidor?: string | null): string {
  const nombre = servidor?.trim() ?? '';
  return nombre ? (NOMBRES[nombre] ?? nombre) : SIN_SERVIDOR;
}

function tituloGrupo(nombre: string, cantidad: number) {
  return (
    <span className="grupo-servidor">
      <span>{nombre}</span>
      <span>{cantidad}</span>
    </span>
  );
}

/**
 * Empresas para un desplegable, separadas por servidor y ordenadas por código.
 * Con un solo servidor van sin título. Las que no tienen servidor quedan al final.
 */
export function empresasPorServidor(empresas: EmpresaDeLista[], prefijo = ''): (Grupo | Opcion)[] {
  const grupos = new Map<string, Opcion[]>();
  for (const empresa of empresas) {
    const servidor = nombreServidor(empresa.servidor);
    const label = etiquetaEmpresaConSede({
      nombre: empresa.nombre,
      codigoEsculapio: empresa.cod,
      sedeComercial: empresa.sede,
    });
    const opcion = {
      value: empresa.value,
      label,
      servidor,
      corto: empresa.cod ?? label,
      title: `${label} · ${servidor}`,
    };
    grupos.set(servidor, [...(grupos.get(servidor) ?? []), opcion]);
  }
  const alFinal = (servidor: string) => (servidor === SIN_SERVIDOR ? 1 : 0);
  const ordenados = [...grupos.entries()]
    .sort(([a], [b]) => alFinal(a) - alFinal(b) || a.localeCompare(b, 'es'))
    .map(([servidor, opciones]) => ({
      servidor,
      opciones: opciones.sort((a, b) => a.corto.localeCompare(b.corto, 'es') || a.label.localeCompare(b.label, 'es')),
    }));
  if (ordenados.length === 1 && !prefijo) return ordenados[0]!.opciones;
  return ordenados.map(({ servidor, opciones }) => ({
    key: servidor,
    servidor,
    label: tituloGrupo(`${prefijo}${servidor}`, opciones.length),
    options: opciones,
  }));
}

const sinTildes = (texto: string) =>
  texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

/** Busca por código, nombre, sede o servidor, sin importar tildes. Con el servidor salen todas las suyas. */
export function buscarEmpresa(escrito: string, opcion?: object): boolean {
  const { label, servidor } = (opcion ?? {}) as { label?: unknown; servidor?: string };
  const donde = sinTildes(`${typeof label === 'string' ? label : ''} ${servidor ?? ''}`);
  return sinTildes(escrito.trim())
    .split(/\s+/)
    .every((palabra) => donde.includes(palabra));
}

/** Lo común de toda lista de empresas: buscador y el nombre del servidor fijo arriba al bajar. */
export const LISTA_EMPRESAS = {
  showSearch: true,
  virtual: false,
  listHeight: 380,
  filterOption: buscarEmpresa,
  classNames: { popup: { root: 'lista-empresas' } },
} satisfies SelectProps;
