'use client';

import { type AdminTeam, formatNumber, normalizeText, plural } from '@innovaverso/contracts';
import Link from 'next/link';
import { useState } from 'react';
import { useLiveData } from '@/components/live/live-provider';
import { useOrg, useOrgPath } from '@/components/org-context';
import { Button, ButtonLink } from '@/components/ui/button';
import { ConfirmButton, Dialog } from '@/components/ui/dialog';
import { Field, Input } from '@/components/ui/field';
import { Empty } from '@/components/ui/notice';
import { Table, Th } from '@/components/ui/table';
import { Tag } from '@/components/ui/tag';
import { useToast } from '@/components/ui/toast';
import { api } from '@/lib/api';
import { useSubmit } from '@/lib/use-submit';
import { AdminHeading } from './admin-heading';
import { DivisionSelect } from './division-select';
import { Filter } from './filter';
import { FormError } from './form-error';
import { NewTeam } from './new-team';
import { RowCheckbox, SelectionBar, useSelection } from './selection';

/** Equipos del evento o, en uno individual, sus participantes. */
export function TeamTable({ initial }: { initial: AdminTeam[] }) {
  const { event } = useOrg();
  const path = useOrgPath();
  const [teams, reload] = useLiveData(`${path}/admin/teams`, initial, ['scoreboard']);
  const [creating, setCreating] = useState(false);
  const [search, setSearch] = useState('');
  const [divisionId, setDivisionId] = useState('');
  const [status, setStatus] = useState('');
  const byTeams = event.mode === 'teams';
  const withDivisions = event.divisions.length > 0;
  const text = normalizeText(search.trim());
  const visible = teams.filter(
    (team) =>
      (!divisionId || (team.division?.id ?? 'none') === divisionId) &&
      (!status ||
        (status === 'banned' && team.banned) ||
        (status === 'hidden' && team.hidden) ||
        (status === 'active' && !team.banned && !team.hidden)) &&
      (!text ||
        normalizeText(team.name).includes(text) ||
        team.members.some((person) => normalizeText(person.name).includes(text))),
  );
  const selection = useSelection(visible.map(({ id }) => id));
  const picked = visible.filter((team) => selection.has(team.id));
  return (
    <>
      <AdminHeading
        title={byTeams ? 'Equipos' : 'Participantes'}
        intro="Los puntos son los reales, aunque el marcador esté congelado."
      >
        {byTeams ? (
          <Button look="primary" onClick={() => setCreating(true)}>
            Crear equipo
          </Button>
        ) : (
          <ButtonLink href="/admin/personas/nuevas" look="primary">
            Añadir personas
          </ButtonLink>
        )}
      </AdminHeading>
      {teams.length === 0 ? (
        <Empty action={<ButtonLink href="/admin/personas/nuevas">Añadir personas con una lista</ButtonLink>}>
          {byTeams
            ? 'Todavía no hay equipos. Aparecerán aquí cuando los armen los participantes, o créalos tú.'
            : 'Todavía no hay participantes. Aparecerán aquí a medida que se inscriban.'}
        </Empty>
      ) : (
        <>
          <div className="mb-4 flex flex-wrap items-end gap-x-4 gap-y-3">
            <Field
              label={byTeams ? 'Buscar equipo o persona' : 'Buscar participante'}
              small
              className="max-w-85 flex-1 basis-55"
            >
              <Input
                type="search"
                className="h-11.5"
                value={search}
                onChange={(input) => setSearch(input.target.value)}
              />
            </Field>
            {withDivisions && (
              <Filter
                label="División"
                value={divisionId}
                onChange={setDivisionId}
                options={[
                  ['', 'Todas'],
                  ...event.divisions.map(({ id, name }): [string, string] => [id, name]),
                  ['none', 'Sin división'],
                ]}
              />
            )}
            <Filter
              label="Estado"
              value={status}
              onChange={setStatus}
              options={[
                ['', 'Todos'],
                ['active', 'Visibles sin sanción'],
                ['hidden', 'Ocultos'],
                ['banned', 'Sancionados'],
              ]}
            />
            {(search || status || divisionId) && (
              <Button
                look="link"
                onClick={() => {
                  setSearch('');
                  setStatus('');
                  setDivisionId('');
                }}
              >
                Limpiar filtros
              </Button>
            )}
            <span role="status" className="ml-auto flex min-h-11.5 items-center text-muted">
              {byTeams
                ? plural(visible.length, 'equipo', 'equipos')
                : plural(visible.length, 'participante', 'participantes')}
            </span>
          </div>
          {picked.length > 0 && (
            <Actions
              picked={picked}
              onClear={selection.clear}
              onChanged={() => {
                selection.clear();
                reload();
              }}
            />
          )}
          {visible.length === 0 ? (
            <Empty>Nadie coincide con esa búsqueda.</Empty>
          ) : (
            <Table
              caption={byTeams ? 'Equipos del evento' : 'Participantes del evento'}
              className="sm:min-w-[720px]"
              head={
                <>
                  <Th className="w-12 pr-0!">
                    <RowCheckbox label="Seleccionar todos" {...selection.all} />
                  </Th>
                  <Th className="w-20 max-sm:hidden">Puesto</Th>
                  <Th>{byTeams ? 'Equipo' : 'Participante'}</Th>
                  {withDivisions && <Th className="max-sm:hidden">División</Th>}
                  <Th className="text-right max-sm:hidden">Puntos</Th>
                </>
              }
            >
              {visible.map((team) => (
                <tr key={team.id}>
                  <td className="pr-0!">
                    <RowCheckbox
                      label={`Seleccionar ${team.name}`}
                      checked={selection.has(team.id)}
                      onChange={(on) => selection.toggle(team.id, on)}
                    />
                  </td>
                  <td className="font-bold max-sm:hidden">{team.position ?? '–'}</td>
                  <th scope="row" className="min-w-36 font-normal">
                    <Link
                      // En un evento individual, su ficha es la de la persona.
                      href={byTeams ? `/admin/equipos/${team.id}` : `/admin/personas/${team.members[0]?.id}`}
                      className="inline-block pt-1 font-bold underline decoration-field underline-offset-[5px] wrap-anywhere hover:decoration-accent"
                    >
                      {team.name}
                    </Link>
                    {team.banned && <Tag>Sancionado</Tag>}
                    {team.hidden && <Tag>Oculto</Tag>}
                    {byTeams && (
                      <span className="block pb-1 text-muted text-note wrap-anywhere">
                        {team.members.map((person) => person.name).join(', ') || 'Sin personas'}
                      </span>
                    )}
                    <span className="block pb-1 text-note sm:hidden">
                      {team.position !== null && `Puesto ${team.position}, `}
                      {plural(team.points, 'punto', 'puntos')}
                    </span>
                  </th>
                  {withDivisions && (
                    <td className="max-sm:hidden">
                      {team.division?.name ?? <span className="text-muted">Sin división</span>}
                    </td>
                  )}
                  <td className="text-right font-bold max-sm:hidden">{formatNumber(team.points)}</td>
                </tr>
              ))}
            </Table>
          )}
        </>
      )}
      {creating && <NewTeam onClose={() => setCreating(false)} />}
    </>
  );
}

/** Lo que se puede hacer con los equipos elegidos. */
function Actions(props: { picked: AdminTeam[]; onClear: () => void; onChanged: () => void }) {
  const { picked, onClear, onChanged } = props;
  const { event } = useOrg();
  const url = `${useOrgPath()}/admin/teams`;
  const toast = useToast();
  const [moving, setMoving] = useState(false);
  const byTeams = event.mode === 'teams';
  const ids = picked.map(({ id }) => id);
  const total = byTeams
    ? plural(picked.length, 'equipo', 'equipos')
    : plural(picked.length, 'participante', 'participantes');
  const change = async (changes: object, done: string) => {
    await api.patch(url, { ids, ...changes });
    toast(`${total}: ${done}`);
    onChanged();
  };
  const show = useSubmit(() => change({ hidden: false }, 'en el marcador otra vez'));
  const forgive = useSubmit(() => change({ banned: false }, 'sin sanción'));
  return (
    <SelectionBar
      label={
        byTeams
          ? plural(picked.length, 'equipo elegido', 'equipos elegidos')
          : plural(picked.length, 'participante elegido', 'participantes elegidos')
      }
      error={(show.error ?? forgive.error)?.message}
      onClear={onClear}
    >
      {event.divisions.length > 0 && (
        <Button size="sm" onClick={() => setMoving(true)}>
          Cambiar división
        </Button>
      )}
      {picked.every((team) => team.hidden) ? (
        <Button size="sm" pending={show.pending} onClick={show.run}>
          Mostrar en el marcador
        </Button>
      ) : (
        <ConfirmButton
          danger={false}
          title={`¿Ocultar ${total}?`}
          description="Pueden seguir jugando, pero no aparecen en el marcador ni cuentan para los puestos."
          confirm="Ocultar"
          onConfirm={() => change({ hidden: true }, 'fuera del marcador')}
        >
          Ocultar
        </ConfirmButton>
      )}
      {picked.every((team) => team.banned) ? (
        <Button size="sm" pending={forgive.pending} onClick={forgive.run}>
          Quitar la sanción
        </Button>
      ) : (
        <ConfirmButton
          title={`¿Sancionar a ${total}?`}
          description="Dejan de poder enviar respuestas y salen del marcador. Sus puntos se guardan: vuelven si quitas la sanción."
          confirm="Sancionar"
          onConfirm={() => change({ banned: true }, 'con sanción')}
        >
          Sancionar
        </ConfirmButton>
      )}
      <ConfirmButton
        look="danger"
        title={byTeams ? `¿Borrar ${total}?` : `¿Sacar del evento a ${total}?`}
        description={<DeleteTeamWarning />}
        confirm={byTeams ? 'Borrar' : 'Sacar del evento'}
        onConfirm={async () => {
          await api.post(`${url}/delete`, { ids });
          toast(byTeams ? `${total} menos` : `${total} fuera del evento`);
          onChanged();
        }}
      >
        {byTeams ? 'Borrar' : 'Sacar del evento'}
      </ConfirmButton>
      {moving && (
        <MoveDivision
          total={total}
          onClose={() => setMoving(false)}
          onMove={(divisionId) => change({ divisionId }, 'división cambiada')}
        />
      )}
    </SelectionBar>
  );
}

export function DeleteTeamWarning() {
  const { event } = useOrg();
  return (
    <p>
      Se borran sus respuestas y sus puntos de este evento. No se puede deshacer.{' '}
      {event.mode === 'teams'
        ? 'Sus personas siguen inscritas, sin equipo.'
        : 'Conservan su cuenta y puedes volver a inscribirlas.'}
    </p>
  );
}

function MoveDivision(props: {
  total: string;
  onClose: () => void;
  onMove: (divisionId: string | null) => Promise<void>;
}) {
  const { total, onClose, onMove } = props;
  const [divisionId, setDivisionId] = useState('');
  const move = useSubmit(() => onMove(divisionId || null));
  return (
    <Dialog open onClose={onClose} title="Cambiar división" above={total}>
      <div className="flex flex-col gap-5">
        <DivisionSelect value={divisionId} onChange={setDivisionId} />
        <FormError error={move.error} />
        <Button look="primary" className="self-start" pending={move.pending} onClick={move.run}>
          Guardar
        </Button>
      </div>
    </Dialog>
  );
}
