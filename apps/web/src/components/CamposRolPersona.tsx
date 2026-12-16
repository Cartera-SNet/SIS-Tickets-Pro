import { Select } from 'antd';

export const NIVELES_OPCIONES = [
  { value: 'N1', label: 'N1 · remoto' },
  { value: 'N2', label: 'N2 · en sitio' },
  { value: 'N3', label: 'N3 · especialista' },
];

export type RolPersona = 'SOLICITANTE' | 'TECNICO' | 'ADMINISTRADOR';

const ETIQUETAS: Record<RolPersona, string> = {
  SOLICITANTE: 'Solicitante',
  TECNICO: 'Técnico',
  ADMINISTRADOR: 'Administrador',
};

/** Rol de la persona y, si es técnico, los niveles que atiende. Cada pantalla decide qué roles ofrece. */
export function CamposRolPersona({
  roles,
  rol,
  niveles,
  alCambiar,
}: {
  roles: readonly RolPersona[];
  rol: RolPersona;
  niveles: string[];
  alCambiar: (cambio: { rol: RolPersona; niveles: string[] }) => void;
}) {
  return (
    <>
      <label>
        <span>Rol</span>
        <Select
          value={rol}
          options={roles.map((valor) => ({ value: valor, label: ETIQUETAS[valor] }))}
          onChange={(valor: RolPersona) =>
            alCambiar({
              rol: valor,
              niveles: valor === 'TECNICO' && niveles.length === 0 ? ['N1', 'N2', 'N3'] : niveles,
            })
          }
        />
      </label>
      {rol === 'TECNICO' && (
        <label>
          <span>Niveles que atiende</span>
          <Select
            mode="multiple"
            value={niveles}
            status={niveles.length === 0 ? 'warning' : undefined}
            placeholder="Elige al menos uno"
            options={NIVELES_OPCIONES}
            onChange={(valores: string[]) => alCambiar({ rol, niveles: valores })}
          />
        </label>
      )}
    </>
  );
}
