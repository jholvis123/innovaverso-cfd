import type { AdminTeam } from '@innovaverso/contracts';
import type { Metadata } from 'next';
import { AddPeople } from '@/components/admin/add-people';
import { fetchApi, requireMember } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Añadir personas' };

export default async function NewPeoplePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug, event } = await requireMember((await params).slug, 'admin');
  const teams = event.mode === 'teams' ? await fetchApi<AdminTeam[]>(`/o/${slug}/admin/teams`) : [];
  return <AddPeople teams={teams.map(({ name }) => name).sort((a, b) => a.localeCompare(b, 'es'))} />;
}
