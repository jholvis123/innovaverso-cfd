'use client';

import {
  type FieldValues,
  formErrors,
  isAnswered,
  type MyTeam,
  type MyTeamUpdate,
  missingFields,
  myTeamUpdateSchema,
} from '@innovaverso/contracts';
import { useRouter } from 'next/navigation';
import { type FormEvent, useState } from 'react';
import { FieldInputs } from '@/components/fields/field-inputs';
import { useOrg, useOrgPath } from '@/components/org-context';
import { Button } from '@/components/ui/button';
import { ConfirmButton } from '@/components/ui/dialog';
import { Field, Input } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { Panel, PanelTitle } from '@/components/ui/panel';
import { useToast } from '@/components/ui/toast';
import { api } from '@/lib/api';
import { useSubmit } from '@/lib/use-submit';
import { TeamInvite } from './team-invite';
import { TeamProfile } from './team-profile';

/** El propio equipo. Quien lo encabeza también cambia su nombre, sus datos y quiénes lo forman. */
export function MyTeamView({ team }: { team: MyTeam }) {
  const { event } = useOrg();
  if (event.mode !== 'teams') return <TeamProfile team={team} />;
  return (
    <TeamProfile
      team={team}
      actions={(person) => team.isCaptain && !person.isCaptain && <Member team={team} person={person} />}
    >
      <TeamInvite team={team} />
      {team.isCaptain && <TeamSettings key={JSON.stringify([team.name, team.details])} team={team} />}
    </TeamProfile>
  );
}

/** Quién lo forma solo cambia antes de la primera respuesta: los puntos son de quienes estaban. */
const canChangeMembers = (team: MyTeam, event: ReturnType<typeof useOrg>['event']) =>
  event.teamCreation && !team.started && event.phase !== 'ended';

function Member({ team, person }: { team: MyTeam; person: { id: string; name: string } }) {
  const { event } = useOrg();
  const path = useOrgPath();
  const router = useRouter();
  const toast = useToast();
  return (
    <span className="ml-auto flex gap-x-4">
      <ConfirmButton
        look="link"
        danger={false}
        title={`¿Pasar el equipo a ${person.name}?`}
        description="Pasa a encabezarlo: podrá cambiar el nombre, el código y quiénes lo forman. Tú sigues en el equipo."
        confirm="Pasar el equipo"
        onConfirm={async () => {
          await api.patch(`${path}/team`, { captainId: person.id } satisfies MyTeamUpdate);
          toast(`${person.name} encabeza el equipo`);
          router.refresh();
        }}
      >
        Pasar el mando
      </ConfirmButton>
      {canChangeMembers(team, event) && (
        <ConfirmButton
          look="link"
          title={`¿Sacar a ${person.name} del equipo?`}
          description="Podrá unirse a otro. Si tiene el código, también puede volver: cámbialo si no quieres."
          confirm="Sacar del equipo"
          onConfirm={async () => {
            await api.delete(`${path}/team/members/${person.id}`);
            toast(`${person.name} ya no está en el equipo`);
            router.refresh();
          }}
        >
          Sacar
        </ConfirmButton>
      )}
    </span>
  );
}

function TeamSettings({ team }: { team: MyTeam }) {
  const { event, fields } = useOrg();
  const path = useOrgPath();
  const router = useRouter();
  const toast = useToast();
  const [name, setName] = useState(team.name);
  const [details, setDetails] = useState<FieldValues>(team.details);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const editable = fields.team.filter((field) => field.editable || !isAnswered(field, team.details));
  const missing = missingFields(fields.team, team.details);
  const renamed = name.trim() !== team.name;
  const newDetails = editable.some(({ id }) => (details[id] ?? '') !== (team.details[id] ?? ''));
  const save = useSubmit(async (input: MyTeamUpdate) => {
    await api.patch(`${path}/team`, input);
    toast('Datos del equipo guardados');
    router.refresh();
  });
  const submit = (submitted: FormEvent) => {
    submitted.preventDefault();
    const input = { ...(renamed && { name }), ...(newDetails && { details }) };
    const found = formErrors(myTeamUpdateSchema, input);
    setErrors(found);
    if (Object.keys(found).length === 0) save.run(input);
  };
  const canDissolve = canChangeMembers(team, event);
  if (!event.nameChanges && editable.length === 0 && !canDissolve) return null;
  const problems = { ...errors, ...save.error?.fields };
  return (
    <Panel>
      <PanelTitle>Datos del equipo</PanelTitle>
      {(event.nameChanges || editable.length > 0) && (
        <form onSubmit={submit} noValidate className="mt-4 flex flex-col gap-5">
          {missing.length > 0 && <Notice>La organización pide datos de tu equipo. Complétalos aquí.</Notice>}
          {save.error && Object.keys(save.error.fields).length === 0 && (
            <Notice tone="bad">{save.error.message}</Notice>
          )}
          {event.nameChanges && (
            <Field label="Nombre" error={problems.name}>
              <Input value={name} onChange={(input) => setName(input.target.value)} autoComplete="off" />
            </Field>
          )}
          <FieldInputs fields={editable} values={details} onChange={setDetails} errors={problems} />
          <Button
            type="submit"
            size="sm"
            className="self-start"
            pending={save.pending}
            disabled={!renamed && !newDetails}
          >
            Guardar
          </Button>
        </form>
      )}
      {canDissolve && (
        <ConfirmButton
          look="link"
          className="mt-3"
          title={`¿Deshacer «${team.name}»?`}
          description="El equipo desaparece y todas sus personas quedan libres para unirse a otro. No se puede deshacer."
          confirm="Deshacer el equipo"
          onConfirm={async () => {
            await api.delete(`${path}/team`);
            window.location.assign('/equipo');
          }}
        >
          Deshacer el equipo
        </ConfirmButton>
      )}
    </Panel>
  );
}
