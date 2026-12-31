'use client';

import { plural } from '@innovaverso/contracts';
import { type FormEvent, useEffect, useState } from 'react';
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
      intro={`En ${event.name} se participa en equipos de hasta ${plural(event.maxTeamSize, 'persona', 'personas')}.`}
    >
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
      {mode === 'join' ? <JoinWithCode code={code} onCode={setCode} /> : <CreateTeam />}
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
  const { event } = useOrg();
  const path = useOrgPath();
  const [name, setName] = useState('');
  const [divisionId, setDivisionId] = useState('');
  const create = useSubmit(() => api.post(`${path}/team`, { name, ...(divisionId && { divisionId }) }));
  const submit = async (submitEvent: FormEvent) => {
    submitEvent.preventDefault();
    if (await create.run()) window.location.assign('/equipo');
  };
  const { fields = {} } = create.error ?? {};
  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-5">
      {create.error && !fields.name && !fields.divisionId && (
        <Notice tone="bad">{create.error.message}</Notice>
      )}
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
      <Button type="submit" look="primary" pending={create.pending}>
        Crear el equipo
      </Button>
    </form>
  );
}
