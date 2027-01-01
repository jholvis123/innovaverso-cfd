'use client';

import { useOrg } from '@/components/org-context';
import { Field, Select } from '@/components/ui/field';

/** División de un participante o de un equipo; no aparece si el evento no las usa. */
export function DivisionSelect(props: {
  value: string;
  onChange: (id: string) => void;
  hint?: string;
  error?: string | undefined;
}) {
  const { value, onChange, hint, error } = props;
  const { event } = useOrg();
  if (event.divisions.length === 0) return null;
  return (
    <Field label="División" hint={hint} error={error}>
      <Select value={value} onChange={(input) => onChange(input.target.value)}>
        <option value="">Sin división</option>
        {event.divisions.map((division) => (
          <option key={division.id} value={division.id}>
            {division.name}
          </option>
        ))}
      </Select>
    </Field>
  );
}
