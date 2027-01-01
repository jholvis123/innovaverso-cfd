'use client';

import {
  type FieldValues,
  fieldText,
  formErrors,
  isAnswered,
  isStaff,
  type MyAccount,
  type MyAccountInput,
  myAccountSchema,
  roleLabels,
} from '@innovaverso/contracts';
import { useRouter } from 'next/navigation';
import { type FormEvent, useState } from 'react';
import { FieldInputs } from '@/components/fields/field-inputs';
import { useOrg, useOrgPath } from '@/components/org-context';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { useToast } from '@/components/ui/toast';
import { api } from '@/lib/api';
import { useSubmit } from '@/lib/use-submit';

/** Nombre y datos de la propia persona en esta organización. */
export function MyDetails({ account }: { account: MyAccount }) {
  const { name: organization, event, viewer, fields } = useOrg();
  const path = useOrgPath();
  const router = useRouter();
  const toast = useToast();
  const [name, setName] = useState(account.displayName);
  const [details, setDetails] = useState<FieldValues>(account.details);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const staff = isStaff(viewer?.role);
  const canRename = event.nameChanges || staff;
  const editable = fields.person.filter((field) => field.editable || !isAnswered(field, account.details));
  const locked = fields.person.filter((field) => !editable.includes(field));
  const save = useSubmit(async (input: MyAccountInput) => {
    await api.put(`${path}/me`, input);
    toast('Datos guardados');
    router.refresh();
  });
  const submit = (submitted: FormEvent) => {
    submitted.preventDefault();
    const input = { displayName: name, details };
    const found = formErrors(myAccountSchema, input);
    setErrors(found);
    if (Object.keys(found).length === 0) save.run(input);
  };
  const problems = { ...errors, ...save.error?.fields };
  const changed =
    name.trim() !== account.displayName ||
    editable.some(({ id }) => (details[id] ?? '') !== (account.details[id] ?? ''));
  const facts = [
    ...(canRename ? [] : [['Nombre visible', account.displayName]]),
    ['Entras con', account.login],
    [`En ${organization}`, viewer?.role ? roleLabels[viewer.role] : 'Sin inscripción'],
    ...locked.map((field) => [field.label, fieldText(field, account.details[field.id])]),
  ] as [string, string][];
  return (
    <>
      <dl className="mt-3">
        {facts.map(([label, value]) => (
          <div
            key={label}
            className="flex flex-wrap justify-between gap-x-6 border-line border-t py-2.5 first:border-t-0"
          >
            <dt className="text-muted">{label}</dt>
            <dd className="font-semibold wrap-anywhere">{value}</dd>
          </div>
        ))}
      </dl>
      {!canRename && (
        <p className="mt-1 text-muted text-note">El nombre solo lo puede cambiar la organización.</p>
      )}
      {(canRename || editable.length > 0) && (
        <form onSubmit={submit} noValidate className="mt-4 flex max-w-105 flex-col gap-5">
          {save.error && Object.keys(save.error.fields).length === 0 && (
            <Notice tone="bad">{save.error.message}</Notice>
          )}
          {canRename && (
            <Field
              label="Nombre visible"
              hint="Lo ven los demás participantes. Puede ser un apodo."
              error={problems.displayName}
            >
              <Input value={name} onChange={(input) => setName(input.target.value)} autoComplete="nickname" />
            </Field>
          )}
          <FieldInputs
            fields={editable}
            values={details}
            onChange={setDetails}
            errors={problems}
            lenient={staff}
          />
          <Button
            type="submit"
            look="primary"
            pending={save.pending}
            disabled={!changed}
            className="self-start"
          >
            Guardar mis datos
          </Button>
        </form>
      )}
    </>
  );
}
