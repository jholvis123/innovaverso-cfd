'use client';

import { type CreateTeamInput, type FieldValues, plural } from '@innovaverso/contracts';
import { type FormEvent, useEffect, useState } from 'react';
import { FieldInputs } from '@/components/fields/field-inputs';
import { useOrg, useOrgPath } from '@/components/org-context';
import { FormPage } from '@/components/site/form-page';
import { Button } from '@/components/ui/button';
import { Choices, Field, Input, Segments } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { api } from '@/lib/api';
import { useLinkHash } from '@/lib/use-link-hash';
import { useSubmit } from '@/lib/use-submit';

/** Unirse a un equipo con su código o crear uno. */
export function JoinTeam() {
  const { event } = useOrg();
  const [mode, setMode] = useState<'join' | 'create'>('join');
  const [code, setCode] = useState('');
  // El código puede venir en el enlace que comparte el equipo: /equipo#ABCD-1234
  const linkCode = useLinkHash();
  useEffect(() => {
    if (linkCode) setCode(linkCode);
  }, [linkCode]);
  return (
    <FormPage
      title="Tu equipo"
      intro={`En ${event.name} se participa en equipos de hasta ${plural(event.maxTeamSize, 'persona', 'personas')}.${
        event.teamCreation ? '' : ' Los arma la organización: pídele el código del tuyo.'
      }`}
    >
      {event.teamCreation && (
        <Segments
          label="Qué quieres hacer"
          value={mode}
          onChange={setMode}
          className="mb-6 w-max"
          options={[
            { value: 'join', label: 'Unirme a uno' },
            { value: 'create', label: 'Crear uno' },
          ]}
        />
      )}
      {mode === 'join' || !event.teamCreation ? (
        <JoinWithCode code={code} onCode={setCode} />
      ) : (
        <CreateTeam />
      )}
    </FormPage>
  );
}

function JoinWithCode({ code, onCode }: { code: string; onCode: (code: string) => void }) {
  const path = useOrgPath();
  const join = useSubmit(() => api.post(`${path}/team/join`, { code }));
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (await join.run()) window.location.assign('/equipo');
  };
  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-5">
      {join.error && !join.error.fields.code && <Notice tone="bad">{join.error.message}</Notice>}
      <Field
        label="Código del equipo"
        hint="Lo ve cualquiera que ya esté en el equipo."
        error={join.error?.fields.code}
      >
        <Input
          value={code}
          onChange={(event) => onCode(event.target.value)}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          className="font-mono text-lg uppercase"
        />
      </Field>
      <Button type="submit" look="primary" pending={join.pending}>
        Unirme
      </Button>
    </form>
  );
}

function CreateTeam() {
  const { event, fields: org } = useOrg();
  const path = useOrgPath();
  const [name, setName] = useState('');
  const [divisionId, setDivisionId] = useState('');
  const [details, setDetails] = useState<FieldValues>({});
  const create = useSubmit(() => {
    const input: CreateTeamInput = { name, ...(divisionId && { divisionId }), details };
    return api.post(`${path}/team`, input);
  });
  const submit = async (submitEvent: FormEvent) => {
    submitEvent.preventDefault();
    if (await create.run()) window.location.assign('/equipo');
  };
  const { fields = {} } = create.error ?? {};
  const isShown = ['name', 'divisionId', ...org.team.map(({ id }) => `details.${id}`)].some(
    (field) => fields[field],
  );
  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-5">
      {create.error && !isShown && <Notice tone="bad">{create.error.message}</Notice>}
      <Field label="Nombre del equipo" error={fields.name}>
        <Input value={name} onChange={(event) => setName(event.target.value)} autoComplete="off" />
      </Field>
      {event.divisions.length > 0 && (
        <Choices
          legend="División"
          value={divisionId}
          options={event.divisions.map(({ id, name }) => ({ value: id, label: name }))}
          onChange={setDivisionId}
          error={fields.divisionId}
        />
      )}
      <FieldInputs fields={org.team} values={details} onChange={setDetails} errors={fields} />
      <Button type="submit" look="primary" pending={create.pending}>
        Crear el equipo
      </Button>
    </form>
  );
}
