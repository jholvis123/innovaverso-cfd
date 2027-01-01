'use client';

import { type FieldValues, type MyAccount, type MyAccountInput, missingFields } from '@innovaverso/contracts';
import { useRouter } from 'next/navigation';
import { type FormEvent, useState } from 'react';
import { FieldInputs } from '@/components/fields/field-inputs';
import { useOrg, useOrgPath } from '@/components/org-context';
import { FormPage } from '@/components/site/form-page';
import { Button } from '@/components/ui/button';
import { Notice } from '@/components/ui/notice';
import { api } from '@/lib/api';
import { useSubmit } from '@/lib/use-submit';

/** Lo que la organización empezó a pedir después de la inscripción. Sin eso no se ven los retos. */
export function MissingDetails({ account }: { account: MyAccount }) {
  const { name, fields } = useOrg();
  const path = useOrgPath();
  const router = useRouter();
  const [missing] = useState(() => missingFields(fields.person, account.details));
  const [details, setDetails] = useState<FieldValues>({});
  const save = useSubmit(async () => {
    const input: MyAccountInput = { displayName: account.displayName, details };
    await api.put(`${path}/me`, input);
    router.refresh();
  });
  const errors = save.error?.fields ?? {};
  const isShown = missing.some(({ id }) => errors[`details.${id}`]);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    save.run();
  };
  return (
    <FormPage
      title="Completa tus datos"
      intro={`${name} te pide ${missing.length === 1 ? 'un dato más' : 'unos datos más'} para mostrarte los retos.`}
    >
      <form onSubmit={submit} noValidate className="flex flex-col gap-5">
        {save.error && !isShown && <Notice tone="bad">{save.error.message}</Notice>}
        <FieldInputs fields={missing} values={details} onChange={setDetails} errors={errors} />
        <Button type="submit" look="primary" pending={save.pending}>
          Guardar y ver los retos
        </Button>
      </form>
    </FormPage>
  );
}
