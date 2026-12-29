/** Cómo afecta el problema. La API calcula la prioridad con estos datos. */
export const IMPACTOS = [
  { value: 'sigo', label: 'Puedo seguir trabajando', datos: { puedeTrabajar: true, personas: 1, areaCompleta: false } },
  {
    value: 'varios',
    label: 'Afecta a varias personas, pero pueden trabajar',
    datos: { puedeTrabajar: true, personas: 2, areaCompleta: false },
  },
  { value: 'detenido', label: 'No puedo trabajar', datos: { puedeTrabajar: false, personas: 1, areaCompleta: false } },
  { value: 'area', label: 'Toda el área está detenida', datos: { puedeTrabajar: false, personas: 5, areaCompleta: true } },
] as const;

export type Impacto = (typeof IMPACTOS)[number]['value'];

export function datosDeImpacto(impacto?: Impacto) {
  return (IMPACTOS.find((fila) => fila.value === impacto) ?? IMPACTOS[0]).datos;
}
