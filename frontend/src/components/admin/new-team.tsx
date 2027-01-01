'use client';

import { type FieldValues, formErrors, type NewTeamInput, newTeamSchema } from '@innovaverso/contracts';
import { useRouter } from 'next/navigation';
import { type FormEvent, useState } from 'react';
import { FieldInputs } from '@/components/fields/field-inputs';
import { useOrg, useOrgPath } from '@/components/org-context';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Field, Input } from '@/components/ui/field';
import { api } from '@/lib/api';
import { useSubmit } from '@/lib/use-submit';
import { DivisionSelect } from './division-select';
import { FormError } from './form-error';

/** Equipo que crea la organización. Nace vacío, con su código para que se unan sus personas. */
export function NewTeam({ onClose }: { onClose: () => void }) {
  const { fields } = useOrg();
  const path = useOrgPath();
  const router = useRouter();
  const [name, setName] = useState('');
  const [divisionId, setDivisionId] = useState('');
  const [details, setDetails] = useState<FieldValues>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const create = useSubmit(async (input: NewTeamInput) => {
    const { id } = await api.post<{ id: string }>(`${path}/admin/teams`, input);
    router.push(`/admin/equipos/${id}`);
  });
  const submit = (submitted: FormEvent) => {
    submitted.preventDefault();
    const input = { name, divisionId: divisionId || null, details };
    const found = formErrors(newTeamSchema, input);
    setErrors(found);
    if (Object.keys(found).length === 0) create.run(input);
  };
  const problems = { ...errors, ...create.error?.fields };
  return (
    <Dialog open onClose={onClose} title="Crear equipo">
      <form onSubmit={submit} noValidate className="flex flex-col gap-5">
        <Field
          label="Nombre"
          hint="Después le pones personas o le das su código a quienes lo forman."
          error={problems.name}
        >
          <Input value={name} onChange={(input) => setName(input.target.value)} autoComplete="off" />
        </Field>
        <DivisionSelect value={divisionId} onChange={setDivisionId} error={problems.divisionId} />
        <FieldInputs fields={fields.team} values={details} onChange={setDetails} errors={problems} lenient />
        <FormError
          error={create.error}
          shown={['name', 'divisionId', ...fields.team.map(({ id }) => `details.${id}`)]}
        />
        <div className="flex justify-end gap-2.5">
          <Button disabled={create.pending} onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" look="primary" pending={create.pending}>
            Crear equipo
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
