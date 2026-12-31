'use client';

import { useEffect, useState } from 'react';
import { zoneName } from '@/lib/time';
import { Field, Select } from './field';

/** El navegador da los nombres de las regiones en inglés. */
const regions: Record<string, string> = {
  Africa: 'África',
  America: 'América',
  Antarctica: 'Antártida',
  Arctic: 'Ártico',
  Atlantic: 'Atlántico',
  Europe: 'Europa',
  Indian: 'Índico',
  Pacific: 'Pacífico',
};
const zoneLabel = (zone: string) => {
  const region = zone.split('/')[0]!;
  return `${zoneName(zone)} (${regions[region] ?? region})`;
};

/** Zona horaria con la que se muestran todas las horas de la página. */
export function ZoneSelect(props: {
  value: string;
  onChange: (zone: string) => void;
  error?: string | undefined;
}) {
  const { value, onChange, error } = props;
  // Cada navegador conoce su propia lista: se completa después de cargar para no diferir del servidor.
  const [zones, setZones] = useState<string[]>([]);
  useEffect(() => setZones(Intl.supportedValuesOf('timeZone')), []);
  const options = zones.includes(value) ? zones : [value, ...zones];
  return (
    <Field label="Zona horaria" hint="Todas las horas de la página se muestran en esta zona." error={error}>
      <Select value={value} onChange={(event) => onChange(event.target.value)}>
        {options.map((zone) => (
          <option key={zone} value={zone}>
            {zoneLabel(zone)}
          </option>
        ))}
      </Select>
    </Field>
  );
}
