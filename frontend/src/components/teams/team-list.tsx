'use client';

import { formatNumber, normalizeText, plural, type TeamCard } from '@innovaverso/contracts';
import Link from 'next/link';
import { useState } from 'react';
import { useLiveData } from '@/components/live/live-provider';
import { useOrg } from '@/components/org-context';
import { Field, Input, Segments } from '@/components/ui/field';
import { Empty } from '@/components/ui/notice';
import { Table, Th } from '@/components/ui/table';
import { cn } from '@/lib/cn';
import { divisionText } from './team-summary';

export function TeamList({ initial }: { initial: TeamCard[] }) {
  const { slug, event, viewer } = useOrg();
  const [teams] = useLiveData(`/o/${slug}/teams`, initial, ['scoreboard']);
  const [search, setSearch] = useState('');
  const [divisionId, setDivisionId] = useState('');
  const text = normalizeText(search.trim());
  const visible = teams
    .filter((team) => !divisionId || team.division?.id === divisionId)
    .filter((team) => normalizeText(team.name).includes(text))
    .sort((a, b) => a.name.localeCompare(b.name, 'es'));
  const withDivisions = event.divisions.length > 0;

  if (teams.length === 0)
    return <Empty>Todavía no hay equipos. Aparecerán aquí a medida que se creen.</Empty>;
  return (
    <>
      <div className="mb-4 flex flex-wrap items-end gap-x-4.5 gap-y-3">
        <Field label="Buscar equipo" small className="max-w-95 flex-1 basis-52">
          <Input
            type="search"
            className="h-11.5"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </Field>
        {withDivisions && (
          <Segments
            label="División"
            value={divisionId}
            onChange={setDivisionId}
            options={[
              { value: '', label: 'Todas' },
              ...event.divisions.map(({ id, name }) => ({ value: id, label: name })),
            ]}
          />
        )}
        <span role="status" className="ml-auto flex min-h-11.5 items-center text-muted">
          {plural(visible.length, 'equipo', 'equipos')}
        </span>
      </div>
      {visible.length === 0 ? (
        <Empty>Ningún equipo coincide con la búsqueda.</Empty>
      ) : (
        <Table
          caption="Equipos"
          head={
            <>
              <Th className="sm:pl-5">Equipo</Th>
              {withDivisions && <Th className="max-sm:hidden">División</Th>}
              <Th className="text-right max-sm:hidden">Personas</Th>
              <Th className="text-right">Puesto</Th>
              <Th className="text-right sm:pr-5">Puntos</Th>
            </>
          }
        >
          {visible.map((team) => (
            <tr key={team.id} className={cn(team.id === viewer?.team?.id && 'bg-good-soft')}>
              <th scope="row" className="font-bold sm:pl-5">
                <Link
                  href={`/equipos/${team.id}`}
                  className="flex min-h-11 items-center underline decoration-field underline-offset-[5px] wrap-anywhere hover:decoration-accent"
                >
                  {team.name}
                </Link>
                <span className="block pb-2 font-normal text-muted text-sm sm:hidden">
                  {divisionText(team.division, team.members)}
                </span>
              </th>
              {withDivisions && (
                <td className="max-sm:hidden">
                  {team.division?.name ?? <span className="text-muted">Sin división</span>}
                </td>
              )}
              <td className="text-right max-sm:hidden">{team.members}</td>
              <td className="text-right">{team.position ? `${team.position}.º` : '–'}</td>
              <td className="text-right font-bold sm:pr-5">{formatNumber(team.points)}</td>
            </tr>
          ))}
        </Table>
      )}
    </>
  );
}
