import type { AdminTeamDetail } from '@innovaverso/contracts';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { TeamView } from '@/components/admin/team-view';
import { fetchOrNotFound, requireMember } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Administrar equipo' };

export default async function AdminTeamPage(props: { params: Promise<{ slug: string; id: string }> }) {
  const { slug: name, id } = await props.params;
  const { slug, event } = await requireMember(name, 'admin');
  const team = await fetchOrNotFound<AdminTeamDetail>(`/o/${slug}/admin/teams/${encodeURIComponent(id)}`);
  const [person] = team.members;
  if (event.mode === 'individual' && person) redirect(`/admin/personas/${person.id}`);
  return (
    <TeamView
      // Al guardar, los campos vuelven a partir de lo que quedó guardado.
      key={JSON.stringify([team.name, team.division, team.details])}
      team={team}
    />
  );
}
