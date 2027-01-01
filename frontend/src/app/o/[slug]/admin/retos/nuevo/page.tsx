import type { AdminChallengeRow, ChallengeModule } from '@innovaverso/contracts';
import type { Metadata } from 'next';
import { ChallengeEditor } from '@/components/admin/challenge-editor';
import { fetchApi, requireMember } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Nuevo reto' };

export default async function NewChallengePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await requireMember((await params).slug, 'author');
  const [others, modules] = await Promise.all([
    fetchApi<AdminChallengeRow[]>(`/o/${slug}/admin/challenges`),
    fetchApi<ChallengeModule[]>(`/o/${slug}/admin/modules`),
  ]);
  return <ChallengeEditor challenge={null} others={others} modules={modules} />;
}
