'use client';

import {
  type AdminTeam,
  awardSchema,
  formatNumber,
  formErrors,
  plural,
  teamUpdateSchema,
} from '@innovaverso/contracts';
import { type FormEvent, type ReactNode, useState } from 'react';
import { useOrg, useOrgPath } from '@/components/org-context';
import { Button, ButtonLink } from '@/components/ui/button';
import { CopyButton } from '@/components/ui/copy-button';
import { ConfirmButton, Dialog } from '@/components/ui/dialog';
import { Field, Input, Select } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { useToast } from '@/components/ui/toast';
import { api } from '@/lib/api';
import { formatCode } from '@/lib/format';
import { toNumber } from '@/lib/number';
import { formatShort } from '@/lib/time';
import { useSubmit } from '@/lib/use-submit';

interface TeamProps {
  team: AdminTeam;
  onChanged: () => void;
}

export function TeamDialog({ team, onClose, onChanged }: TeamProps & { onClose: () => void }) {
  const { event } = useOrg();
  const byTeams = event.mode === 'teams';
  return (
    <Dialog
      open
      wide
      onClose={onClose}
      title={team.name}
      above={`${team.position === null ? 'Fuera del marcador' : `Puesto ${team.position}`}, ${plural(team.points, 'punto', 'puntos')}`}
    >
      <div className="flex flex-col gap-6">
        <Details team={team} onChanged={onChanged} />
        {byTeams && <Members team={team} onChanged={onChanged} />}
        <Awards team={team} onChanged={onChanged} />
        <Restrictions team={team} onChanged={onChanged} />
        <div className="flex flex-wrap gap-2.5 border-line border-t pt-5">
          <ButtonLink size="sm" href={`/equipos/${team.id}`}>
            Ver su avance
          </ButtonLink>
          <ButtonLink size="sm" href={`/admin/envios?equipo=${team.id}`}>
            Ver sus envíos
          </ButtonLink>
        </div>
      </div>
    </Dialog>
  );
}

const Heading = ({ children }: { children: ReactNode }) => <h3 className="mb-2 font-bold">{children}</h3>;

function Details({ team, onChanged }: TeamProps) {
  const { event } = useOrg();
  const path = useOrgPath();
  const toast = useToast();
  const [name, setName] = useState(team.name);
  const [divisionId, setDivisionId] = useState(team.division?.id ?? '');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const newName = name.trim() !== team.name;
  const newDivision = divisionId !== (team.division?.id ?? '');
  const save = useSubmit(async () => {
    // Uno por uno: así cada cambio queda por separado en el registro de actividad.
    if (newName) await api.patch(`${path}/admin/teams/${team.id}`, { name });
    if (newDivision) await api.patch(`${path}/admin/teams/${team.id}`, { divisionId: divisionId || null });
    toast('Cambios guardados');
    onChanged();
  });
  const submit = (submitted: FormEvent) => {
    submitted.preventDefault();
    const found = formErrors(teamUpdateSchema, { name });
    setErrors(found);
    if (Object.keys(found).length === 0) save.run();
  };
  return (
    <form onSubmit={submit} noValidate>
      <div className="flex flex-wrap items-start gap-3">
        <Field label="Nombre" className="flex-1 basis-55" error={errors.name ?? save.error?.fields.name}>
          <Input
            value={name}
            onChange={(input) => {
              setName(input.target.value);
              setErrors({});
              save.clear();
            }}
          />
        </Field>
        {event.divisions.length > 0 && (
          <Field label="División" className="flex-1 basis-45" error={save.error?.fields.divisionId}>
            <Select value={divisionId} onChange={(input) => setDivisionId(input.target.value)}>
              <option value="">Sin división</option>
              {event.divisions.map((division) => (
                <option key={division.id} value={division.id}>
                  {division.name}
                </option>
              ))}
            </Select>
          </Field>
        )}
        <Button
          type="submit"
          look="primary"
          className="mt-7.5"
          pending={save.pending}
          disabled={!newName && !newDivision}
        >
          Guardar
        </Button>
      </div>
      <GeneralError error={save.error} />
    </form>
  );
}

/** Los errores de un campo ya se ven en él. */
const GeneralError = ({ error }: { error: ReturnType<typeof useSubmit>['error'] }) =>
  error && Object.keys(error.fields).length === 0 ? (
    <Notice tone="bad" className="mt-3">
      {error.message}
    </Notice>
  ) : null;

function Members({ team, onChanged }: TeamProps) {
  const { event } = useOrg();
  const path = useOrgPath();
  const toast = useToast();
  const code = formatCode(team.joinCode);
  return (
    <div>
      <Heading>
        {team.members.length} de {event.maxTeamSize} personas
      </Heading>
      {team.members.length > 0 && (
        <ul className="mb-3 rounded-xl border border-line">
          {team.members.map((person) => (
            <li
              key={person.id}
              className="flex items-center gap-3 border-line border-b py-1 pr-2 pl-4 last:border-b-0"
            >
              <span className="min-w-0 flex-1 wrap-anywhere">
                {person.name}
                {person.isCaptain && <span className="text-muted">, encabeza el equipo</span>}
              </span>
              <ConfirmButton
                look="link"
                className="px-2"
                title={`¿Sacar a ${person.name} del equipo?`}
                description="Los puntos que ya ganó se quedan en el equipo. Podrá unirse a otro o crear uno nuevo."
                confirm="Sacar del equipo"
                onConfirm={async () => {
                  await api.patch(`${path}/admin/people/${person.id}`, { teamId: null });
                  toast(`${person.name} ya no está en el equipo`);
                  onChanged();
                }}
              >
                Sacar
              </ConfirmButton>
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <span>
          Código para unirse: <code className="font-mono text-lg tracking-wider">{code}</code>
        </span>
        <CopyButton label="Copiar enlace" text={() => `${window.location.origin}/equipo#${code}`} />
      </div>
    </div>
  );
}

function Awards({ team, onChanged }: TeamProps) {
  const { timeZone } = useOrg();
  const path = useOrgPath();
  const toast = useToast();
  const [points, setPoints] = useState('');
  const [reason, setReason] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const url = `${path}/admin/teams/${team.id}/awards`;
  const give = useSubmit(async (input: { points: number; reason: string }) => {
    await api.post(url, input);
    setPoints('');
    setReason('');
    toast(input.points > 0 ? 'Puntos añadidos' : 'Puntos quitados');
    onChanged();
  });
  const submit = (submitted: FormEvent) => {
    submitted.preventDefault();
    const input = { points: toNumber(points), reason };
    const found = formErrors(awardSchema, input);
    setErrors(found);
    if (Object.keys(found).length === 0) give.run(input);
  };
  return (
    <div>
      <Heading>Puntos fuera de los retos</Heading>
      {team.awards.length > 0 && (
        <ul className="mb-3 rounded-xl border border-line">
          {team.awards.map((award) => (
            <li
              key={award.id}
              className="flex items-center gap-3 border-line border-b py-1 pr-2 pl-4 last:border-b-0"
            >
              <strong className="tnum min-w-14 font-bold">{signed(award.points)}</strong>
              <span className="min-w-0 flex-1 wrap-anywhere">
                {award.reason}{' '}
                <time dateTime={award.at} className="text-muted text-note">
                  {formatShort(award.at, timeZone)}
                </time>
              </span>
              <ConfirmButton
                look="link"
                className="px-2"
                title="¿Anular esos puntos?"
                description={`Se anulan ${signed(award.points)} puntos por «${award.reason}».`}
                confirm="Anular"
                onConfirm={async () => {
                  await api.delete(`${url}/${award.id}`);
                  toast('Puntos anulados');
                  onChanged();
                }}
              >
                Anular
              </ConfirmButton>
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={submit} noValidate>
        <div className="flex flex-wrap items-start gap-3">
          <Field label="Puntos" small className="w-28" error={errors.points}>
            <Input
              type="number"
              inputMode="numeric"
              step={10}
              placeholder="50"
              value={points}
              onChange={(input) => setPoints(input.target.value)}
            />
          </Field>
          <Field label="Motivo" small className="flex-1 basis-55" error={errors.reason}>
            <Input
              placeholder="Mejor explicación en clase"
              value={reason}
              onChange={(input) => setReason(input.target.value)}
            />
          </Field>
          <Button type="submit" className="mt-6.25" pending={give.pending}>
            Añadir
          </Button>
        </div>
        <p className="mt-1.5 text-muted text-note">Con un número negativo se quitan puntos.</p>
        <GeneralError error={give.error} />
      </form>
    </div>
  );
}

const signed = (points: number) => `${points > 0 ? '+' : '−'}${formatNumber(Math.abs(points))}`;

function Restrictions({ team, onChanged }: TeamProps) {
  const { event } = useOrg();
  const path = useOrgPath();
  const toast = useToast();
  const change = async (changes: { hidden: boolean } | { banned: boolean }, done: string) => {
    await api.patch(`${path}/admin/teams/${team.id}`, changes);
    toast(done);
    onChanged();
  };
  const show = useSubmit(() => change({ hidden: false }, 'Ya aparece en el marcador'));
  const forgive = useSubmit(() => change({ banned: false }, 'Sanción quitada'));
  const what = event.mode === 'teams' ? 'el equipo' : 'a la persona';
  return (
    <div>
      <Heading>Marcador y sanciones</Heading>
      <div className="flex flex-wrap gap-2.5">
        {team.hidden ? (
          <Button size="sm" onClick={show.run} pending={show.pending}>
            Volver a mostrar en el marcador
          </Button>
        ) : (
          <ConfirmButton
            danger={false}
            title={`¿Ocultar ${what}?`}
            description="Puede seguir jugando, pero no aparece en el marcador ni cuenta para los puestos. Sirve para equipos de prueba o invitados."
            confirm="Ocultar"
            onConfirm={() => change({ hidden: true }, 'Ya no aparece en el marcador')}
          >
            Ocultar del marcador
          </ConfirmButton>
        )}
        {team.banned ? (
          <Button size="sm" onClick={forgive.run} pending={forgive.pending}>
            Quitar la sanción
          </Button>
        ) : (
          <ConfirmButton
            look="danger"
            title={`¿Sancionar ${what}?`}
            description="Deja de poder enviar respuestas y sale del marcador. Sus puntos se guardan: vuelven si quitas la sanción."
            confirm="Sancionar"
            onConfirm={() => change({ banned: true }, 'Sanción aplicada')}
          >
            Sancionar
          </ConfirmButton>
        )}
      </div>
      <GeneralError error={show.error ?? forgive.error} />
    </div>
  );
}
