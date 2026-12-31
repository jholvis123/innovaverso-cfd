'use client';

import { type AdminPerson, hasRole, roleLabels } from '@innovaverso/contracts';
import { useState } from 'react';
import { useOrg } from '@/components/org-context';
import { Button } from '@/components/ui/button';
import { Table, Th } from '@/components/ui/table';
import { formatDay } from '@/lib/time';
import { PersonDialog } from './person-dialog';

export interface TeamOption {
  id: string;
  name: string;
}

export function PeopleTable({ people, teams }: { people: AdminPerson[]; teams: TeamOption[] }) {
  const { event, viewer, timeZone } = useOrg();
  const [openId, setOpenId] = useState<string | null>(null);
  const open = people.find((person) => person.id === openId);
  const byTeams = event.mode === 'teams';
  return (
    <>
      <Table
        caption="Personas de la organización"
        className="sm:min-w-[760px]"
        head={
          <>
            <Th>Persona</Th>
            <Th className="max-sm:hidden">Permisos</Th>
            <Th className="max-sm:hidden">{byTeams ? 'Equipo' : 'En este evento'}</Th>
            <Th className="max-sm:hidden">Desde</Th>
            <Th>
              <span className="sr-only">Acciones</span>
            </Th>
          </>
        }
      >
        {people.map((person) => {
          const isSelf = person.login === viewer?.login;
          // Solo el propietario puede tocar a quienes administran.
          const manageable = !isSelf && (viewer?.role === 'owner' || !hasRole(person.role, 'admin'));
          return (
            <tr key={person.id}>
              <th scope="row" className="min-w-36 font-normal">
                <span className="font-bold wrap-anywhere">{person.name}</span>
                {person.blocked && (
                  <span className="ml-2.5 rounded-full bg-bad-soft px-2.5 py-0.5 font-semibold text-bad text-sm">
                    Bloqueada
                  </span>
                )}
                <span className="block text-muted text-note wrap-anywhere">{person.login}</span>
                <span className="block text-note wrap-anywhere sm:hidden">
                  {roleLabels[person.role]}
                  {byTeams && person.team && `, ${person.team.name}`}
                </span>
              </th>
              <td className="max-sm:hidden">{roleLabels[person.role]}</td>
              <td className="min-w-32 wrap-anywhere max-sm:hidden">
                {(byTeams && person.team?.name) || (
                  <span className="text-muted">
                    {person.enrolled ? (byTeams ? 'Inscrita, sin equipo' : 'Inscrita') : 'No participa'}
                  </span>
                )}
              </td>
              <td className="whitespace-nowrap max-sm:hidden">{formatDay(person.joinedAt, timeZone)}</td>
              <td className="text-right">
                {manageable ? (
                  <Button
                    size="sm"
                    aria-label={`Administrar ${person.name}`}
                    onClick={() => setOpenId(person.id)}
                  >
                    Administrar
                  </Button>
                ) : (
                  <span className="flex min-h-11 items-center justify-end text-muted">
                    {isSelf ? 'Tu cuenta' : ''}
                  </span>
                )}
              </td>
            </tr>
          );
        })}
      </Table>
      {open && <PersonDialog key={open.id} person={open} teams={teams} onClose={() => setOpenId(null)} />}
    </>
  );
}
