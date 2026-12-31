import type { AdminChallengeRow } from '@innovaverso/contracts';
import type { Metadata } from 'next';
import { ChallengeEditor } from '@/components/admin/challenge-editor';
import { fetchApi, requireMember } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Nuevo reto' };

export default async function NewChallengePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await requireMember((await params).slug, 'author');
  const others = await fetchApi<AdminChallengeRow[]>(`/o/${slug}/admin/challenges`);
  return <ChallengeEditor challenge={null} others={others} />;
}
