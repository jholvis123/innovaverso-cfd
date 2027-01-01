'use client';

import { type AdminPerson, type Credentials, hasRole, plural, roleLabels } from '@innovaverso/contracts';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useOrg, useOrgPath } from '@/components/org-context';
import { Button } from '@/components/ui/button';
import { ConfirmButton, Dialog } from '@/components/ui/dialog';
import { Table, Th } from '@/components/ui/table';
import { Tag } from '@/components/ui/tag';
import { useToast } from '@/components/ui/toast';
import { api } from '@/lib/api';
import { formatDay } from '@/lib/time';
import { useSubmit } from '@/lib/use-submit';
import { CredentialsList } from './credentials';
import { RowCheckbox, SelectionBar, useSelection } from './selection';

export function PeopleTable({ people }: { people: AdminPerson[] }) {
  const { event, viewer, timeZone } = useOrg();
  const [credentials, setCredentials] = useState<Credentials[] | null>(null);
  const byTeams = event.mode === 'teams';
  // Solo el propietario toca a quienes administran, y nadie cambia su propia cuenta desde aquí.
  const manageable = people.filter(
    (person) =>
      !isSelf(person, viewer?.login) && (viewer?.role === 'owner' || !hasRole(person.role, 'admin')),
  );
  const selection = useSelection(manageable.map(({ id }) => id));
  const picked = manageable.filter((person) => selection.has(person.id));
  return (
    <>
      {picked.length > 0 && (
        <Actions picked={picked} onClear={selection.clear} onCredentials={setCredentials} />
      )}
      <Table
        caption="Personas de la organización"
        className="sm:min-w-[760px]"
        head={
          <>
            <Th className="w-12 pr-0!">
              {manageable.length > 0 && <RowCheckbox label="Seleccionar a todas" {...selection.all} />}
            </Th>
            <Th>Persona</Th>
            <Th className="max-sm:hidden">Permisos</Th>
            <Th className="max-sm:hidden">{byTeams ? 'Equipo' : 'En este evento'}</Th>
            <Th className="max-sm:hidden">Desde</Th>
          </>
        }
      >
        {people.map((person) => (
          <tr key={person.id}>
            <td className="pr-0!">
              {manageable.includes(person) && (
                <RowCheckbox
                  label={`Seleccionar a ${person.name}`}
                  checked={selection.has(person.id)}
                  onChange={(on) => selection.toggle(person.id, on)}
                />
              )}
            </td>
            <th scope="row" className="min-w-36 font-normal">
              <Link
                href={`/admin/personas/${person.id}`}
                className="inline-block pt-1 font-bold underline decoration-field underline-offset-[5px] wrap-anywhere hover:decoration-accent"
              >
                {person.name}
              </Link>
              {person.blocked && <Tag>Bloqueada</Tag>}
              {person.incomplete && <Tag tone="info">Le faltan datos</Tag>}
              <span className="block pb-1 text-muted text-note wrap-anywhere">
                {person.login}
                {isSelf(person, viewer?.login) && ' (tu cuenta)'}
              </span>
              <span className="block pb-1 text-note wrap-anywhere sm:hidden">
                {roleLabels[person.role]}
                {byTeams && person.team && `, ${person.team.name}`}
              </span>
            </th>
            <td className="max-sm:hidden">{roleLabels[person.role]}</td>
            <td className="min-w-32 wrap-anywhere max-sm:hidden">
              {(byTeams && person.team?.name) || (
                <span className="text-muted">{placeOf(person, byTeams)}</span>
              )}
            </td>
            <td className="whitespace-nowrap max-sm:hidden">{formatDay(person.joinedAt, timeZone)}</td>
          </tr>
        ))}
      </Table>
      {credentials && <NewPasswords people={credentials} onClose={() => setCredentials(null)} />}
    </>
  );
}

const isSelf = (person: AdminPerson, login: string | undefined) => person.login === login;

const placeOf = ({ enrolled, role }: AdminPerson, byTeams: boolean): string =>
  enrolled
    ? byTeams
      ? 'Inscrita, sin equipo'
      : 'Inscrita'
    : role === 'player'
      ? 'Sin inscribir'
      : 'Organiza';

/** Lo que se puede hacer con las personas elegidas. Cada botón aparece solo si sirve para todas ellas. */
function Actions(props: {
  picked: AdminPerson[];
  onClear: () => void;
  onCredentials: (people: Credentials[]) => void;
}) {
  const { picked, onClear, onCredentials } = props;
  const { event } = useOrg();
  const url = `${useOrgPath()}/admin/people`;
  const router = useRouter();
  const toast = useToast();
  const ids = picked.map(({ id }) => id);
  const total = plural(picked.length, 'persona', 'personas');
  const finish = (message: string) => {
    toast(message);
    onClear();
    router.refresh();
  };
  const setBlocked = async (blocked: boolean) => {
    await api.patch(url, { ids, blocked });
    finish(blocked ? `${total} sin acceso` : `${total} con acceso otra vez`);
  };
  const unblock = useSubmit(() => setBlocked(false));
  const enroll = useSubmit(async () => {
    await api.post(`${url}/enroll`, { ids });
    finish(`${total} en ${event.name}`);
  });
  return (
    <SelectionBar
      label={plural(picked.length, 'persona elegida', 'personas elegidas')}
      error={(unblock.error ?? enroll.error)?.message}
      onClear={onClear}
    >
      {picked.every((person) => !person.enrolled && person.role === 'player') && (
        <Button size="sm" pending={enroll.pending} onClick={enroll.run}>
          Inscribir en el evento
        </Button>
      )}
      {picked.every((person) => person.hasUsername) && (
        <ConfirmButton
          danger={false}
          title={`¿Crear contraseñas nuevas para ${total}?`}
          description="Las contraseñas que usan ahora dejan de servir y se cierran sus sesiones. Verás las nuevas una sola vez, para repartirlas."
          confirm="Crear contraseñas"
          onConfirm={async () => onCredentials(await api.post<Credentials[]>(`${url}/passwords`, { ids }))}
        >
          Contraseñas nuevas
        </ConfirmButton>
      )}
      {picked.every((person) => person.blocked) ? (
        <Button size="sm" pending={unblock.pending} onClick={unblock.run}>
          Dejar entrar otra vez
        </Button>
      ) : (
        <ConfirmButton
          title={`¿Bloquear a ${total}?`}
          description="No podrán entrar a la página hasta que quites el bloqueo. Los puntos que ganaron no cambian."
          confirm="Bloquear"
          onConfirm={() => setBlocked(true)}
        >
          Bloquear
        </ConfirmButton>
      )}
      <ConfirmButton
        look="danger"
        title={`¿Borrar a ${total}?`}
        description={<DeleteWarning people={picked} />}
        confirm="Borrar"
        onConfirm={async () => {
          await api.post(`${url}/delete`, { ids });
          finish(`${total} menos en tu página`);
        }}
      >
        Borrar
      </ConfirmButton>
    </SelectionBar>
  );
}

/** Lo que se pierde al borrar cuentas. */
export function DeleteWarning({ people }: { people: AdminPerson[] }) {
  const { event } = useOrg();
  return (
    <>
      <p>
        Se borran también sus respuestas
        {event.mode === 'teams' && people.some((person) => person.team)
          ? ', y su equipo pierde los puntos que consiguieron con ellas'
          : ' y sus puntos'}
        , en este evento y en los anteriores. No se puede deshacer.
      </p>
      {people.some((person) => !person.hasUsername) && (
        <p className="mt-2">
          Quien entra con correo conserva su cuenta, pero deja de pertenecer a tu organización.
        </p>
      )}
      <p className="mt-2">Para que solo dejen de entrar, usa «Bloquear».</p>
    </>
  );
}

export function NewPasswords({ people, onClose }: { people: Credentials[]; onClose: () => void }) {
  const only = people.length === 1 ? people[0] : undefined;
  return (
    <Dialog
      open
      wide={!only}
      onClose={onClose}
      title={only ? 'Contraseña nueva' : 'Contraseñas nuevas'}
      above={only?.name}
    >
      <p className="mb-4">
        {only ? 'Entrégala' : 'Guárdalas o repártelas'} ahora: por seguridad,{' '}
        <strong className="font-bold">no se {only ? 'vuelve' : 'vuelven'} a mostrar</strong>.
      </p>
      <CredentialsList people={people} />
    </Dialog>
  );
}
