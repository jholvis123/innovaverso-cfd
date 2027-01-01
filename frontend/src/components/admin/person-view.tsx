'use client';

import {
  type AdminPersonDetail,
  type AdminTeam,
  type Credentials,
  type FieldValues,
  formatNumber,
  formErrors,
  hasRole,
  personUpdateSchema,
  ROLES,
  type Role,
  roleDescriptions,
  roleLabels,
  type SecretLink,
} from '@innovaverso/contracts';
import { useRouter } from 'next/navigation';
import { type FormEvent, useState } from 'react';
import { FieldInputs } from '@/components/fields/field-inputs';
import { useOrg, useOrgPath } from '@/components/org-context';
import { Button, ButtonLink } from '@/components/ui/button';
import { ConfirmButton } from '@/components/ui/dialog';
import { Field, Input, Select } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { type Figure, Figures, Panel, PanelTitle } from '@/components/ui/panel';
import { Tag } from '@/components/ui/tag';
import { useToast } from '@/components/ui/toast';
import { api } from '@/lib/api';
import { formatDay } from '@/lib/time';
import { useSubmit } from '@/lib/use-submit';
import { AdminHeading } from './admin-heading';
import { DivisionSelect } from './division-select';
import { FormError } from './form-error';
import { DeleteWarning, NewPasswords } from './people-table';
import { ProgressTable } from './progress-table';
import { SecretLinkBox } from './secret-link-box';
import { TeamAwards } from './team-awards';
import { TeamRestrictions } from './team-restrictions';

export interface TeamOption {
  id: string;
  name: string;
}

/** Todo sobre una persona: sus datos, su acceso y cómo le va en el evento. */
export function PersonView(props: {
  person: AdminPersonDetail;
  /** En un evento individual, su lugar en el marcador. */
  seat: AdminTeam | null;
  teams: TeamOption[];
}) {
  const { person, seat, teams } = props;
  const { event, viewer, timeZone } = useOrg();
  const router = useRouter();
  const isSelf = person.login === viewer?.login;
  const manageable = !isSelf && (viewer?.role === 'owner' || !hasRole(person.role, 'admin'));
  const { progress } = person;
  return (
    <>
      <AdminHeading
        back={{ href: '/admin/personas', label: 'Cuentas' }}
        title={person.name}
        intro={
          <>
            {person.login} · {roleLabels[person.role]} · desde el {formatDay(person.joinedAt, timeZone)}
            {person.blocked && <Tag>Bloqueada</Tag>}
          </>
        }
      >
        {person.enrolled && (
          <ButtonLink
            size="sm"
            href={
              seat
                ? `/admin/envios?equipo=${seat.id}`
                : `/admin/envios?buscar=${encodeURIComponent(person.name)}`
            }
          >
            Ver sus envíos
          </ButtonLink>
        )}
      </AdminHeading>
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_370px]">
        <div className="flex min-w-0 flex-col gap-5">
          {progress ? (
            <>
              <Figures items={figures(progress, seat)} />
              <ProgressTable progress={progress} />
            </>
          ) : (
            <Panel>
              <PanelTitle>En este evento</PanelTitle>
              <p className="mt-2 text-muted">
                {person.role === 'player'
                  ? `No está inscrita en ${event.name}.`
                  : 'Ayuda a organizar: no compite ni aparece en el marcador.'}
              </p>
              {person.role === 'player' && manageable && <Enroll person={person} />}
            </Panel>
          )}
          {seat && <TeamAwards team={seat} onChanged={router.refresh} />}
        </div>
        <div className="flex min-w-0 flex-col gap-5">
          {manageable ? (
            <>
              <Details person={person} seat={seat} teams={teams} />
              <Access person={person} />
              {seat && <TeamRestrictions team={seat} onChanged={router.refresh} />}
              <Remove person={person} />
            </>
          ) : (
            <Panel>
              <PanelTitle>Datos</PanelTitle>
              <p className="mt-2 text-muted">
                {isSelf ? (
                  <>
                    Es tu cuenta. Tu nombre, tu correo y tu contraseña se cambian en{' '}
                    <a href="/cuenta" className="text-ink underline underline-offset-4">
                      Mi cuenta
                    </a>
                    .
                  </>
                ) : (
                  'Solo quien es propietario puede cambiar la cuenta de otro administrador.'
                )}
              </p>
            </Panel>
          )}
        </div>
      </div>
    </>
  );
}

function figures(progress: NonNullable<AdminPersonDetail['progress']>, seat: AdminTeam | null): Figure[] {
  const solved = progress.filter((row) => row.state === 'solved');
  const solvedFigure = {
    label: 'Resueltos',
    value: `${formatNumber(solved.length)} de ${formatNumber(progress.length)}`,
  };
  if (seat)
    return [
      { label: 'Puesto', value: seat.position ? `${seat.position}.º` : 'Sin puesto' },
      { label: 'Puntos', value: formatNumber(seat.points) },
      solvedFigure,
    ];
  return [
    {
      label: 'Puntos que aportó',
      value: formatNumber(solved.reduce((total, row) => total + row.points, 0)),
    },
    solvedFigure,
    { label: 'Envíos', value: formatNumber(progress.reduce((total, row) => total + row.attempts, 0)) },
  ];
}

function Enroll({ person }: { person: AdminPersonDetail }) {
  const path = useOrgPath();
  const router = useRouter();
  const enroll = useSubmit(async () => {
    await api.post(`${path}/admin/people/enroll`, { ids: [person.id] });
    router.refresh();
  });
  return (
    <div className="mt-4 flex flex-col items-start gap-3">
      <Button size="sm" pending={enroll.pending} onClick={enroll.run}>
        Inscribir en el evento
      </Button>
      <FormError error={enroll.error} />
    </div>
  );
}

function Details(props: { person: AdminPersonDetail; seat: AdminTeam | null; teams: TeamOption[] }) {
  const { person, seat, teams } = props;
  const { event, viewer, fields } = useOrg();
  const path = useOrgPath();
  const router = useRouter();
  const toast = useToast();
  const [name, setName] = useState(person.name);
  const [username, setUsername] = useState(person.login);
  const [role, setRole] = useState<Role>(person.role);
  const [teamId, setTeamId] = useState(person.team?.id ?? '');
  const [divisionId, setDivisionId] = useState(seat?.division?.id ?? '');
  const [details, setDetails] = useState<FieldValues>(person.details);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const canMove = event.mode === 'teams' && person.enrolled && role === 'player';
  const newDetails = fields.person.some(({ id }) => (details[id] ?? '') !== (person.details[id] ?? ''));
  const changes = {
    ...(name.trim() !== person.name && { displayName: name }),
    ...(person.hasUsername && username !== person.login && { username }),
    ...(role !== person.role && { role }),
    ...(canMove && teamId !== (person.team?.id ?? '') && { teamId: teamId || null }),
    ...(newDetails && { details }),
  };
  const newDivision = seat !== null && divisionId !== (seat.division?.id ?? '');
  const save = useSubmit(async () => {
    if (Object.keys(changes).length > 0) await api.patch(`${path}/admin/people/${person.id}`, changes);
    if (newDivision) await api.patch(`${path}/admin/teams/${seat.id}`, { divisionId: divisionId || null });
    toast('Cambios guardados');
    router.refresh();
  });
  const submit = (submitted: FormEvent) => {
    submitted.preventDefault();
    const found = formErrors(personUpdateSchema, changes);
    setErrors(found);
    if (Object.keys(found).length === 0) save.run();
  };
  const problems = { ...errors, ...save.error?.fields };
  const roles = ROLES.filter(
    (option) => viewer?.role === 'owner' || option === 'player' || option === 'author',
  );
  return (
    <Panel>
      <PanelTitle>Datos</PanelTitle>
      <form onSubmit={submit} noValidate className="mt-4 flex flex-col gap-5">
        <Field label="Nombre visible" error={problems.displayName}>
          <Input value={name} onChange={(input) => setName(input.target.value)} />
        </Field>
        {person.hasUsername ? (
          <Field
            label="Usuario"
            hint="Entra con él, sin correo. Para dar permisos hace falta una cuenta con correo: envíale una invitación."
            error={problems.username}
          >
            <Input
              value={username}
              onChange={(input) => setUsername(input.target.value)}
              autoCapitalize="none"
              autoComplete="off"
              spellCheck={false}
            />
          </Field>
        ) : (
          <Field label="Permisos" hint={roleDescriptions[role]}>
            <Select value={role} onChange={(input) => setRole(input.target.value as Role)}>
              {roles.map((option) => (
                <option key={option} value={option}>
                  {roleLabels[option]}
                </option>
              ))}
            </Select>
          </Field>
        )}
        {canMove && (
          <Field
            label="Equipo"
            hint="Los puntos que ya ganó se quedan en el equipo donde los ganó."
            error={problems.teamId}
          >
            <Select value={teamId} onChange={(input) => setTeamId(input.target.value)}>
              <option value="">Sin equipo</option>
              {teams.map((team) => (
                <option key={team.id} value={team.id}>
                  {team.name}
                </option>
              ))}
            </Select>
          </Field>
        )}
        {seat && <DivisionSelect value={divisionId} onChange={setDivisionId} error={problems.divisionId} />}
        <FieldInputs
          fields={fields.person}
          values={details}
          onChange={setDetails}
          errors={problems}
          lenient
        />
        <FormError
          error={save.error}
          shown={[
            'displayName',
            'username',
            'teamId',
            'divisionId',
            ...fields.person.map(({ id }) => `details.${id}`),
          ]}
        />
        <Button
          type="submit"
          look="primary"
          className="self-start"
          pending={save.pending}
          disabled={Object.keys(changes).length === 0 && !newDivision}
        >
          Guardar cambios
        </Button>
      </form>
    </Panel>
  );
}

/** Contraseña y bloqueo: se aplican al momento. */
function Access({ person }: { person: AdminPersonDetail }) {
  const path = useOrgPath();
  const router = useRouter();
  const toast = useToast();
  const [link, setLink] = useState<SecretLink | null>(null);
  const [credentials, setCredentials] = useState<Credentials[] | null>(null);
  const url = `${path}/admin/people/${person.id}`;
  const makeLink = useSubmit(async () => setLink(await api.post<SecretLink>(`${url}/password-link`)));
  const setBlocked = async (blocked: boolean) => {
    await api.patch(url, { blocked });
    toast(blocked ? `${person.name} ya no puede entrar` : `${person.name} puede entrar otra vez`);
    router.refresh();
  };
  const unblock = useSubmit(() => setBlocked(false));
  const error = makeLink.error ?? unblock.error;
  return (
    <Panel>
      <PanelTitle>Acceso</PanelTitle>
      {link ? (
        <div className="mt-3.5">
          <SecretLinkBox link={link}>Enlace para que {person.name} cree su contraseña</SecretLinkBox>
        </div>
      ) : (
        <p className="mt-1.5 text-muted">
          {person.hasUsername
            ? 'Si olvidó su contraseña, crea una nueva y dásela, o envíale un enlace de un solo uso para que la elija.'
            : 'Entra con su correo: solo esta persona puede cambiar su contraseña.'}
        </p>
      )}
      <div className="mt-3.5 flex flex-wrap gap-2.5">
        {person.hasUsername && (
          <>
            <ConfirmButton
              danger={false}
              title={`¿Crear una contraseña nueva para ${person.name}?`}
              description="La que usa ahora deja de servir y se cierran sus sesiones. Verás la nueva una sola vez."
              confirm="Crear contraseña"
              onConfirm={async () =>
                setCredentials(
                  await api.post<Credentials[]>(`${path}/admin/people/passwords`, { ids: [person.id] }),
                )
              }
            >
              Contraseña nueva
            </ConfirmButton>
            {!link && (
              <Button size="sm" onClick={makeLink.run} pending={makeLink.pending}>
                Crear enlace de contraseña
              </Button>
            )}
          </>
        )}
        {person.blocked ? (
          <Button size="sm" onClick={unblock.run} pending={unblock.pending}>
            Dejar entrar otra vez
          </Button>
        ) : (
          <ConfirmButton
            look="danger"
            title={`¿Bloquear a ${person.name}?`}
            description="No podrá entrar a la página hasta que quites el bloqueo. Los puntos que ganó no cambian."
            confirm="Bloquear"
            onConfirm={() => setBlocked(true)}
          >
            Bloquear
          </ConfirmButton>
        )}
      </div>
      {error && (
        <Notice tone="bad" className="mt-3">
          {error.message}
        </Notice>
      )}
      {credentials && <NewPasswords people={credentials} onClose={() => setCredentials(null)} />}
    </Panel>
  );
}

function Remove({ person }: { person: AdminPersonDetail }) {
  const path = useOrgPath();
  const router = useRouter();
  const toast = useToast();
  return (
    <ConfirmButton
      look="link"
      className="self-start text-bad"
      title={`¿Borrar a ${person.name}?`}
      description={<DeleteWarning people={[person]} />}
      confirm="Borrar"
      onConfirm={async () => {
        await api.post(`${path}/admin/people/delete`, { ids: [person.id] });
        toast(`${person.name} ya no está en tu página`);
        router.push('/admin/personas');
        router.refresh();
      }}
    >
      Borrar esta cuenta
    </ConfirmButton>
  );
}
