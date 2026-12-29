import { Select } from 'antd';
import { useEffect, useState } from 'react';
import { api } from '../api/http';

type Persona = { id: string; nombre: string; esJefeArea?: boolean };

/** Elige quién responde por un equipo y firma su acta de mantenimiento. */
export function ResponsableEquipo({
  sedeId,
  value,
  onChange,
  disabled,
}: {
  sedeId?: string | null;
  value?: string | null;
  onChange?: (valor: string | undefined) => void;
  disabled?: boolean;
}) {
  const [personas, setPersonas] = useState<Persona[]>([]);

  useEffect(() => {
    let vivo = true;
    setPersonas([]);
    if (!sedeId) return;
    api<Persona[]>(`/api/inventario/responsables?sede=${sedeId}`)
      .then((lista) => {
        if (vivo) setPersonas(Array.isArray(lista) ? lista : []);
      })
      .catch(() => undefined);
    return () => {
      vivo = false;
    };
  }, [sedeId]);

  return (
    <Select
      showSearch
      allowClear
      aria-label="Responsable del equipo"
      style={{ width: '100%', minWidth: 240 }}
      disabled={disabled || !sedeId}
      placeholder={sedeId ? 'Elige un responsable' : 'Primero elige la sede'}
      value={value ?? undefined}
      onChange={(valor?: string) => onChange?.(valor)}
      optionFilterProp="label"
      options={personas.map((persona) => ({
        value: persona.id,
        label: persona.esJefeArea ? `${persona.nombre} · Jefe de área` : persona.nombre,
      }))}
    />
  );
}
