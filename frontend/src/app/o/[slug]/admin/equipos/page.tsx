import type { AdminTeam } from '@innovaverso/contracts';
import type { Metadata } from 'next';
import { AdminHeading } from '@/components/admin/admin-heading';
import { TeamTable } from '@/components/admin/team-table';
import { fetchApi, requireMember } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Administrar equipos' };

export default async function AdminTeamsPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug, event } = await requireMember((await params).slug, 'admin');
  const teams = await fetchApi<AdminTeam[]>(`/o/${slug}/admin/teams`);
  return (
    <>
      <AdminHeading
        title={event.mode === 'teams' ? 'Equipos' : 'Participantes'}
        intro="Los puntos son los reales, aunque el marcador esté congelado."
      />
      <TeamTable initial={teams} />
    </>
  );
}
