import type { AdminChallengeRow, TeamCard } from '@innovaverso/contracts';
import type { Metadata } from 'next';
import { ChallengeTable } from '@/components/admin/challenge-table';
import { fetchApi, requireMember } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Administrar retos' };

export default async function AdminChallengesPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await requireMember((await params).slug, 'author');
  const [challenges, teams] = await Promise.all([
    fetchApi<AdminChallengeRow[]>(`/o/${slug}/admin/challenges`),
    fetchApi<TeamCard[]>(`/o/${slug}/teams`),
  ]);
  return <ChallengeTable initial={challenges} teams={teams.length} />;
}
