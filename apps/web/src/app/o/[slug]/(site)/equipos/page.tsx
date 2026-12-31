import type { TeamCard } from '@innovaverso/contracts';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { PageHeading } from '@/components/site/page-heading';
import { TeamList } from '@/components/teams/team-list';
import { fetchApi, requireMember } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Equipos' };

export default async function TeamsPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug, event } = await requireMember((await params).slug);
  if (event.mode === 'individual') redirect('/usuarios');
  return (
    <>
      <PageHeading above={event.name} title="Equipos" />
      <div className="wrap">
        <TeamList initial={await fetchApi<TeamCard[]>(`/o/${slug}/teams`)} />
      </div>
    </>
  );
}
