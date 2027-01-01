import { type BoardView, isStaff, type MyAccount } from '@innovaverso/contracts';
import type { Metadata } from 'next';
import { MissingDetails } from '@/components/account/missing-details';
import { ChallengeBoard } from '@/components/challenges/challenge-board';
import { WaitingRoom } from '@/components/challenges/waiting-room';
import { fetchApi, requireMember } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Retos' };

export default async function ChallengesPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug, event, viewer } = await requireMember((await params).slug);
  if (viewer.incomplete) return <MissingDetails account={await fetchApi<MyAccount>(`/o/${slug}/me`)} />;
  if (event.phase === 'upcoming' && !isStaff(viewer.role)) return <WaitingRoom />;
  return <ChallengeBoard initial={await fetchApi<BoardView>(`/o/${slug}/challenges`)} />;
}
