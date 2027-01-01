import type { AdminPersonDetail, AdminTeam } from '@innovaverso/contracts';
import type { Metadata } from 'next';
import { PersonView } from '@/components/admin/person-view';
import { fetchApi, fetchOrNotFound, requireMember } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Persona' };

export default async function PersonPage(props: { params: Promise<{ slug: string; id: string }> }) {
  const { slug: name, id } = await props.params;
  const { slug, event } = await requireMember(name, 'admin');
  const person = await fetchOrNotFound<AdminPersonDetail>(
    `/o/${slug}/admin/people/${encodeURIComponent(id)}`,
  );
  const teams = person.enrolled ? await fetchApi<AdminTeam[]>(`/o/${slug}/admin/teams`) : [];
  const alone = event.mode === 'individual';
  return (
    <PersonView
      // Al guardar, los campos vuelven a partir de lo que quedó guardado.
      key={JSON.stringify([person.name, person.login, person.role, person.team, person.details])}
      person={person}
      seat={(alone && teams.find((team) => team.id === person.team?.id)) || null}
      teams={
        alone
          ? []
          : teams
              .map((team) => ({ id: team.id, name: team.name }))
              .sort((a, b) => a.name.localeCompare(b.name, 'es'))
      }
    />
  );
}
