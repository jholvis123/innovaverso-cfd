import { type ChallengeCard, isStaff, type MyTeam } from '@innovaverso/contracts';
import type { Metadata } from 'next';
import { ChallengeBoard } from '@/components/challenges/challenge-board';
import { WaitingRoom } from '@/components/challenges/waiting-room';
import { fetchApi, requireMember } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Retos' };

export default async function ChallengesPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug, event, viewer } = await requireMember((await params).slug);
  if (event.phase === 'upcoming' && !isStaff(viewer.role)) return <WaitingRoom />;
  const [challenges, team] = await Promise.all([
    fetchApi<ChallengeCard[]>(`/o/${slug}/challenges`),
    viewer.team ? fetchApi<MyTeam>(`/o/${slug}/team`) : null,
  ]);
  return <ChallengeBoard challenges={challenges} team={team} />;
}
