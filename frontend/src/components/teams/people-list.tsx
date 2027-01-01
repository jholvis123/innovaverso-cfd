'use client';

import { normalizeText, type PersonCard, plural } from '@innovaverso/contracts';
import Link from 'next/link';
import { useState } from 'react';
import { useOrg } from '@/components/org-context';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { Empty } from '@/components/ui/notice';

const step = 120;

export function PeopleList({ people }: { people: PersonCard[] }) {
  const { event } = useOrg();
  const [search, setSearch] = useState('');
  const [limit, setLimit] = useState(step);
  const text = normalizeText(search.trim());
  const found = people.filter(
    ({ name, team }) =>
      normalizeText(name).includes(text) || (team && normalizeText(team.name).includes(text)),
  );

  if (people.length === 0) return <Empty>Todavía no hay nadie inscrito en el evento.</Empty>;
  return (
    <>
      <div className="mb-4 flex flex-wrap items-end gap-x-4.5 gap-y-3">
        <Field
          label={event.mode === 'teams' ? 'Buscar por nombre o equipo' : 'Buscar por nombre'}
          small
          className="max-w-95 flex-1 basis-52"
        >
          <Input
            type="search"
            className="h-11.5"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </Field>
        <span role="status" className="ml-auto flex min-h-11.5 items-center text-muted">
          {plural(found.length, 'persona', 'personas')}
        </span>
      </div>
      {found.length === 0 && <Empty>Nadie coincide con la búsqueda.</Empty>}
      <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(260px,100%),1fr))] gap-3">
        {found.slice(0, limit).map((person) => (
          <li key={person.id} className="rounded-[14px] border border-line bg-card px-4.5 py-3">
            <PersonName person={person} byTeams={event.mode === 'teams'} />
            {event.mode === 'teams' &&
              (person.team ? (
                <Link
                  href={`/equipos/${person.team.id}`}
                  className="text-muted underline decoration-field underline-offset-4 wrap-anywhere hover:text-ink"
                >
                  {person.team.name}
                </Link>
              ) : (
                <span className="text-muted">Sin equipo</span>
              ))}
          </li>
        ))}
      </ul>
      {found.length > limit && (
        <Button className="mt-4" onClick={() => setLimit(limit + step)}>
          Ver más
        </Button>
      )}
    </>
  );
}

/** Quien participa por su cuenta tiene sus resultados en la página de su puesto. */
function PersonName({ person, byTeams }: { person: PersonCard; byTeams: boolean }) {
  return (
    <Link
      href={byTeams || !person.team ? `/usuarios/${person.id}` : `/equipos/${person.team.id}`}
      className="block font-bold underline decoration-field underline-offset-[5px] wrap-anywhere hover:decoration-accent"
    >
      {person.name}
    </Link>
  );
}
