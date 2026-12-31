'use client';

import { Field, Select } from '@/components/ui/field';

/** Filtro de un formulario de búsqueda: se aplica al elegir, sin pulsar «Buscar». */
export function AutoSelect(props: {
  label: string;
  name: string;
  value: string;
  options: [value: string, label: string][];
}) {
  const { label, name, value, options } = props;
  return (
    <Field label={label} small className="max-w-60">
      <Select
        key={value}
        name={name}
        defaultValue={value}
        className="h-11.5"
        onChange={(event) => event.currentTarget.form?.requestSubmit()}
      >
        {options.map(([option, text]) => (
          <option key={option} value={option}>
            {text}
          </option>
        ))}
      </Select>
    </Field>
  );
}
