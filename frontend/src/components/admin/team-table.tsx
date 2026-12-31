'use client';

import { type AdminTeam, formatNumber, normalizeText, plural } from '@innovaverso/contracts';
import { useState } from 'react';
import { useLiveData } from '@/components/live/live-provider';
import { useOrg, useOrgPath } from '@/components/org-context';
import { Button, ButtonLink } from '@/components/ui/button';
import { Field, Input, Select } from '@/components/ui/field';
import { Empty } from '@/components/ui/notice';
import { Table, Th } from '@/components/ui/table';
import { TeamDialog } from './team-dialog';

export function TeamTable({ initial }: { initial: AdminTeam[] }) {
  const { event } = useOrg();
  const path = useOrgPath();
  const [teams, reload] = useLiveData(`${path}/admin/teams`, initial, ['scoreboard']);
  const [search, setSearch] = useState('');
  const [divisionId, setDivisionId] = useState('');
  const [status, setStatus] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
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
  const open = teams.find((team) => team.id === openId);

  if (teams.length === 0)
    return (
      <Empty
        action={
          <ButtonLink href="/admin/invitaciones" look="primary">
            Invitar participantes
          </ButtonLink>
        }
      >
        {byTeams ? 'Todavía no hay equipos.' : 'Todavía no hay participantes.'} Aparecerán aquí a medida que
        se inscriban.
      </Empty>
    );
  return (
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
          <Field label="División" small className="max-w-60">
            <Select
              className="h-11.5"
              value={divisionId}
              onChange={(input) => setDivisionId(input.target.value)}
            >
              <option value="">Todas</option>
              {event.divisions.map(({ id, name }) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
              <option value="none">Sin división</option>
            </Select>
          </Field>
        )}
        <Field label="Estado" small>
          <Select className="h-11.5" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">Todos</option>
            <option value="active">Visibles sin sanción</option>
            <option value="hidden">Ocultos</option>
            <option value="banned">Sancionados</option>
          </Select>
        </Field>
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
      {visible.length === 0 ? (
        <Empty>Nadie coincide con esa búsqueda.</Empty>
      ) : (
        <Table
          caption={byTeams ? 'Equipos del evento' : 'Participantes del evento'}
          className="sm:min-w-[720px]"
          head={
            <>
              <Th className="w-20 max-sm:hidden">Puesto</Th>
              <Th>{byTeams ? 'Equipo' : 'Participante'}</Th>
              {withDivisions && <Th className="max-sm:hidden">División</Th>}
              <Th className="text-right max-sm:hidden">Puntos</Th>
              <Th>
                <span className="sr-only">Acciones</span>
              </Th>
            </>
          }
        >
          {visible.map((team) => (
            <tr key={team.id}>
              <td className="font-bold max-sm:hidden">{team.position ?? '–'}</td>
              <th scope="row" className="min-w-36 font-normal">
                <span className="font-bold wrap-anywhere">{team.name}</span>
                {team.banned && <Tag>Sancionado</Tag>}
                {team.hidden && <Tag>Oculto</Tag>}
                {byTeams && (
                  <span className="block text-muted text-note wrap-anywhere">
                    {team.members.map((person) => person.name).join(', ') || 'Sin personas'}
                  </span>
                )}
                <span className="block text-note sm:hidden">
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
              <td className="text-right">
                <Button size="sm" aria-label={`Administrar ${team.name}`} onClick={() => setOpenId(team.id)}>
                  Administrar
                </Button>
              </td>
            </tr>
          ))}
        </Table>
      )}
      {open && <TeamDialog key={open.id} team={open} onClose={() => setOpenId(null)} onChanged={reload} />}
    </>
  );
}

const Tag = ({ children }: { children: string }) => (
  <span className="ml-2.5 rounded-full bg-bad-soft px-2.5 py-0.5 font-semibold text-bad text-sm">
    {children}
  </span>
);
