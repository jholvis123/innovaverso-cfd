'use client';

import {
  type AdminPerson,
  type AdminTeamDetail,
  type FieldValues,
  formatNumber,
  formErrors,
  type Page,
  plural,
  teamUpdateSchema,
} from '@innovaverso/contracts';
import { Crown } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type FormEvent, useState } from 'react';
import { FieldInputs } from '@/components/fields/field-inputs';
import { useOrg, useOrgPath } from '@/components/org-context';
import { Button, ButtonLink } from '@/components/ui/button';
import { CopyButton } from '@/components/ui/copy-button';
import { ConfirmButton, Dialog } from '@/components/ui/dialog';
import { Field, Input } from '@/components/ui/field';
import { Empty } from '@/components/ui/notice';
import { Figures, Panel, PanelTitle } from '@/components/ui/panel';
import { Tag } from '@/components/ui/tag';
import { useToast } from '@/components/ui/toast';
import { api } from '@/lib/api';
import { formatCode } from '@/lib/format';
import { useSubmit } from '@/lib/use-submit';
import { AdminHeading } from './admin-heading';
import { DivisionSelect } from './division-select';
import { FormError } from './form-error';
import { ProgressTable } from './progress-table';
import { TeamAwards } from './team-awards';
import { TeamRestrictions } from './team-restrictions';
import { DeleteTeamWarning } from './team-table';

/** Todo sobre un equipo: cómo va, quiénes lo forman y qué puntos le dio la organización. */
export function TeamView({ team }: { team: AdminTeamDetail }) {
  const router = useRouter();
  const path = useOrgPath();
  const toast = useToast();
  const solved = team.progress.filter((row) => row.state === 'solved').length;
  return (
    <>
      <AdminHeading
        back={{ href: '/admin/equipos', label: 'Equipos' }}
        title={team.name}
        intro={
          <>
            {[team.division?.name, plural(team.members.length, 'persona', 'personas')]
              .filter(Boolean)
              .join(' · ')}
            {team.banned && <Tag>Sancionado</Tag>}
            {team.hidden && <Tag>Oculto</Tag>}
          </>
        }
      >
        <ButtonLink size="sm" href={`/equipos/${team.id}`}>
          Ver su página
        </ButtonLink>
        <ButtonLink size="sm" href={`/admin/envios?equipo=${team.id}`}>
          Ver sus envíos
        </ButtonLink>
      </AdminHeading>
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_370px]">
        <div className="flex min-w-0 flex-col gap-5">
          <Figures
            items={[
              { label: 'Puesto', value: team.position ? `${team.position}.º` : 'Sin puesto' },
              { label: 'Puntos', value: formatNumber(team.points) },
              {
                label: 'Resueltos',
                value: `${formatNumber(solved)} de ${formatNumber(team.progress.length)}`,
              },
            ]}
          />
          <ProgressTable progress={team.progress} withPerson />
          <TeamAwards team={team} onChanged={router.refresh} />
        </div>
        <div className="flex min-w-0 flex-col gap-5">
          <Members team={team} />
          <Details team={team} />
          <TeamRestrictions team={team} onChanged={router.refresh} />
          <ConfirmButton
            look="link"
            className="self-start text-bad"
            title={`¿Borrar «${team.name}»?`}
            description={<DeleteTeamWarning />}
            confirm="Borrar"
            onConfirm={async () => {
              await api.post(`${path}/admin/teams/delete`, { ids: [team.id] });
              toast(`«${team.name}» ya no está en el evento`);
              router.push('/admin/equipos');
              router.refresh();
            }}
          >
            Borrar este equipo
          </ConfirmButton>
        </div>
      </div>
    </>
  );
}

function Members({ team }: { team: AdminTeamDetail }) {
  const { event } = useOrg();
  const path = useOrgPath();
  const router = useRouter();
  const toast = useToast();
  const [adding, setAdding] = useState(false);
  const code = formatCode(team.joinCode);
  const lead = useSubmit(async (person: { id: string; name: string }) => {
    await api.patch(`${path}/admin/teams/${team.id}`, { captainId: person.id });
    toast(`${person.name} encabeza el equipo`);
    router.refresh();
  });
  return (
    <Panel>
      <PanelTitle>
        {team.members.length} de {plural(event.maxTeamSize, 'persona', 'personas')}
      </PanelTitle>
      {team.members.length > 0 && (
        <ul className="mt-3.5 rounded-xl border border-line">
          {team.members.map((person) => (
            <li
              key={person.id}
              className="flex flex-wrap items-center gap-x-3 border-line border-b py-1 pr-2 pl-4 last:border-b-0"
            >
              <span className="flex min-w-0 items-center gap-2">
                <Link
                  href={`/admin/personas/${person.id}`}
                  className="font-semibold underline decoration-field underline-offset-[5px] wrap-anywhere hover:decoration-accent"
                >
                  {person.name}
                </Link>
                {person.isCaptain && (
                  <span title="Encabeza el equipo" className="flex-none text-accent">
                    <Crown aria-hidden className="size-4.5" />
                    <span className="sr-only">(encabeza el equipo)</span>
                  </span>
                )}
              </span>
              <span className="ml-auto flex">
                {!person.isCaptain && (
                  <Button
                    look="link"
                    size="sm"
                    className="px-2"
                    aria-label={`Poner a ${person.name} al frente`}
                    disabled={lead.pending}
                    onClick={() => lead.run(person)}
                  >
                    Poner al frente
                  </Button>
                )}
                <ConfirmButton
                  look="link"
                  className="px-2"
                  title={`¿Sacar a ${person.name} del equipo?`}
                  description="Los puntos que ya ganó se quedan en el equipo. Podrá unirse a otro o crear uno nuevo."
                  confirm="Sacar del equipo"
                  onConfirm={async () => {
                    await api.patch(`${path}/admin/people/${person.id}`, { teamId: null });
                    toast(`${person.name} ya no está en el equipo`);
                    // Un equipo que se queda vacío puede desaparecer.
                    if (team.members.length === 1) router.push('/admin/equipos');
                    router.refresh();
                  }}
                >
                  Sacar
                </ConfirmButton>
              </span>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-3.5 flex flex-wrap items-center gap-x-4 gap-y-2.5">
        {team.members.length < event.maxTeamSize && (
          <Button size="sm" onClick={() => setAdding(true)}>
            Poner a alguien
          </Button>
        )}
        <CopyButton
          label="Copiar enlace para unirse"
          text={() => `${window.location.origin}/equipo#${code}`}
        />
        <span>
          Código: <code className="font-mono text-lg tracking-wider">{code}</code>
        </span>
      </div>
      <div className="mt-3 empty:hidden">
        <FormError error={lead.error} />
      </div>
      {adding && <AddMember team={team} onClose={() => setAdding(false)} />}
    </Panel>
  );
}

/** Busca entre las personas inscritas que todavía no tienen equipo. */
function AddMember({ team, onClose }: { team: AdminTeamDetail; onClose: () => void }) {
  const path = useOrgPath();
  const router = useRouter();
  const toast = useToast();
  const [search, setSearch] = useState('');
  const [found, setFound] = useState<AdminPerson[] | null>(null);
  const look = useSubmit(async () => {
    const query = new URLSearchParams({ filter: 'noTeam', search });
    setFound((await api.get<Page<AdminPerson>>(`${path}/admin/people?${query}`)).items);
  });
  const add = useSubmit(async (person: AdminPerson) => {
    await api.patch(`${path}/admin/people/${person.id}`, { teamId: team.id });
    toast(`${person.name} ya está en «${team.name}»`);
    router.refresh();
    onClose();
  });
  return (
    <Dialog open onClose={onClose} title="Poner a alguien" above={team.name}>
      <form
        className="flex items-end gap-2.5"
        onSubmit={(event) => {
          event.preventDefault();
          look.run();
        }}
      >
        <Field label="Nombre o usuario" className="flex-1">
          <Input type="search" value={search} onChange={(input) => setSearch(input.target.value)} />
        </Field>
        <Button type="submit" pending={look.pending}>
          Buscar
        </Button>
      </form>
      <p className="mt-1.5 text-muted text-note">
        Aparecen quienes están en el evento y todavía no tienen equipo.
      </p>
      <div className="mt-4 flex flex-col gap-3">
        <FormError error={look.error ?? add.error} />
        {found?.length === 0 && <Empty>Nadie sin equipo coincide con esa búsqueda.</Empty>}
        {found && found.length > 0 && (
          <ul className="max-h-80 overflow-y-auto rounded-xl border border-line">
            {found.map((person) => (
              <li
                key={person.id}
                className="flex items-center gap-3 border-line border-b py-1.5 pr-2 pl-4 last:border-b-0"
              >
                <span className="min-w-0 flex-1 wrap-anywhere">
                  <span className="font-semibold">{person.name}</span>{' '}
                  <span className="text-muted text-note">{person.login}</span>
                </span>
                <Button
                  size="sm"
                  aria-label={`Poner a ${person.name}`}
                  disabled={add.pending}
                  onClick={() => add.run(person)}
                >
                  Poner
                </Button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Dialog>
  );
}

function Details({ team }: { team: AdminTeamDetail }) {
  const { fields } = useOrg();
  const path = useOrgPath();
  const router = useRouter();
  const toast = useToast();
  const [name, setName] = useState(team.name);
  const [divisionId, setDivisionId] = useState(team.division?.id ?? '');
  const [details, setDetails] = useState<FieldValues>(team.details);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const newDetails = fields.team.some(({ id }) => (details[id] ?? '') !== (team.details[id] ?? ''));
  const changes = {
    ...(name.trim() !== team.name && { name }),
    ...(divisionId !== (team.division?.id ?? '') && { divisionId: divisionId || null }),
    ...(newDetails && { details }),
  };
  const save = useSubmit(async () => {
    await api.patch(`${path}/admin/teams/${team.id}`, changes);
    toast('Cambios guardados');
    router.refresh();
  });
  const submit = (submitted: FormEvent) => {
    submitted.preventDefault();
    const found = formErrors(teamUpdateSchema, changes);
    setErrors(found);
    if (Object.keys(found).length === 0) save.run();
  };
  const problems = { ...errors, ...save.error?.fields };
  return (
    <Panel>
      <PanelTitle>Datos</PanelTitle>
      <form onSubmit={submit} noValidate className="mt-4 flex flex-col gap-5">
        <Field label="Nombre" error={problems.name}>
          <Input value={name} onChange={(input) => setName(input.target.value)} />
        </Field>
        <DivisionSelect value={divisionId} onChange={setDivisionId} error={problems.divisionId} />
        <FieldInputs fields={fields.team} values={details} onChange={setDetails} errors={problems} lenient />
        <FormError
          error={save.error}
          shown={['name', 'divisionId', ...fields.team.map(({ id }) => `details.${id}`)]}
        />
        <Button
          type="submit"
          look="primary"
          className="self-start"
          pending={save.pending}
          disabled={Object.keys(changes).length === 0}
        >
          Guardar cambios
        </Button>
      </form>
    </Panel>
  );
}
