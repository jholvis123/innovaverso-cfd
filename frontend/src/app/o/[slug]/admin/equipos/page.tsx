import type { AdminTeam } from '@innovaverso/contracts';
import type { Metadata } from 'next';
import { TeamTable } from '@/components/admin/team-table';
import { fetchApi, requireMember } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Administrar equipos' };

export default async function AdminTeamsPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await requireMember((await params).slug, 'admin');
  return <TeamTable initial={await fetchApi<AdminTeam[]>(`/o/${slug}/admin/teams`)} />;
}
