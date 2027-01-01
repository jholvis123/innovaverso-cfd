'use client';

import { Field, Select } from '@/components/ui/field';

/** Filtro de una lista que ya está cargada: se aplica al elegir. */
export function Filter(props: {
  label: string;
  value: string;
  options: [value: string, label: string][];
  onChange: (value: string) => void;
}) {
  const { label, value, options, onChange } = props;
  return (
    <Field label={label} small className="max-w-60">
      <Select className="h-11.5" value={value} onChange={(event) => onChange(event.target.value)}>
        {options.map(([option, text]) => (
          <option key={option} value={option}>
            {text}
          </option>
        ))}
      </Select>
    </Field>
  );
}
