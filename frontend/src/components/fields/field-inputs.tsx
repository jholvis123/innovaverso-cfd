'use client';

import { CHECKED, type CustomField, countryOptions, type FieldValues } from '@innovaverso/contracts';
import { useEffect, useId, useState } from 'react';
import { Checkbox, Field, FieldError, Input, Select } from '@/components/ui/field';

/** Los datos que pide la organización, cada uno con el control que le corresponde. */
export function FieldInputs(props: {
  fields: readonly CustomField[];
  values: FieldValues;
  onChange: (values: FieldValues) => void;
  /** Mensajes de la API, con la clave `details.` y el identificador del dato. */
  errors: Record<string, string>;
  /** Los escribe la organización en nombre de otra persona: nada es obligatorio. */
  lenient?: boolean;
}) {
  const { fields, values, onChange, errors, lenient } = props;
  return fields.map((field) => (
    <FieldInput
      key={field.id}
      field={field}
      optional={!field.required && !lenient}
      value={values[field.id] ?? ''}
      error={errors[`details.${field.id}`]}
      onChange={(value) => onChange({ ...values, [field.id]: value })}
    />
  ));
}

interface InputProps {
  field: CustomField;
  optional: boolean;
  value: string;
  error: string | undefined;
  onChange: (value: string) => void;
}

function FieldInput({ field, optional, value, error, onChange }: InputProps) {
  const { kind, options, hint } = field;
  const label = optional ? `${field.label} (opcional)` : field.label;
  if (kind === 'check')
    return <CheckInput label={field.label} hint={hint} value={value} error={error} onChange={onChange} />;
  return (
    <Field label={label} hint={hint} error={error}>
      {kind === 'text' ? (
        <Input value={value} onChange={(event) => onChange(event.target.value)} />
      ) : kind === 'country' ? (
        <CountrySelect value={value} onChange={onChange} />
      ) : (
        <Select value={value} onChange={(event) => onChange(event.target.value)}>
          <option value="">Elige una opción</option>
          {options.map((option) => (
            <option key={option}>{option}</option>
          ))}
        </Select>
      )}
    </Field>
  );
}

function CheckInput(props: Omit<InputProps, 'field' | 'optional'> & { label: string; hint: string }) {
  const { label, hint, value, error, onChange } = props;
  const id = useId();
  return (
    <div>
      <Checkbox
        checked={value === CHECKED}
        aria-invalid={!!error || undefined}
        aria-describedby={
          [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(' ') || undefined
        }
        onChange={(event) => onChange(event.target.checked ? CHECKED : '')}
      >
        <span className="font-semibold">{label}</span>
      </Checkbox>
      {hint && (
        <p id={`${id}-hint`} className="pl-7.5 text-muted text-note">
          {hint}
        </p>
      )}
      <FieldError id={`${id}-error`}>{error}</FieldError>
    </div>
  );
}

function CountrySelect({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  // El servidor y el navegador no siempre escriben igual los países: la lista se llena al cargar.
  const [countries, setCountries] = useState<ReturnType<typeof countryOptions>>([]);
  useEffect(() => setCountries(countryOptions()), []);
  return (
    <Select value={value} onChange={(event) => onChange(event.target.value)} autoComplete="country">
      <option value="">Elige un país</option>
      {countries.map(({ code, name }) => (
        <option key={code} value={code}>
          {name}
        </option>
      ))}
    </Select>
  );
}
