import type { AdminChallengeRow } from '@innovaverso/contracts';
import type { Metadata } from 'next';
import { ChallengeOrder } from '@/components/admin/challenge-order';
import { fetchApi, requireMember } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Orden de los retos' };

export default async function ChallengeOrderPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await requireMember((await params).slug, 'author');
  return <ChallengeOrder challenges={await fetchApi<AdminChallengeRow[]>(`/o/${slug}/admin/challenges`)} />;
}
