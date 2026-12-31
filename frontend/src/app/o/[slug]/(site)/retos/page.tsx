import { type BoardView, isStaff } from '@innovaverso/contracts';
import type { Metadata } from 'next';
import { ChallengeBoard } from '@/components/challenges/challenge-board';
import { WaitingRoom } from '@/components/challenges/waiting-room';
import { fetchApi, requireMember } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Retos' };

export default async function ChallengesPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug, event, viewer } = await requireMember((await params).slug);
  if (event.phase === 'upcoming' && !isStaff(viewer.role)) return <WaitingRoom />;
  return <ChallengeBoard initial={await fetchApi<BoardView>(`/o/${slug}/challenges`)} />;
}
