import type { AdminChallengeRow, ChallengeModule } from '@innovaverso/contracts';
import type { Metadata } from 'next';
import { ChallengeImport } from '@/components/admin/challenge-import';
import { fetchApi, requireMember } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Retos desde una lista' };

export default async function ChallengeListPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await requireMember((await params).slug, 'author');
  const [challenges, modules] = await Promise.all([
    fetchApi<AdminChallengeRow[]>(`/o/${slug}/admin/challenges`),
    fetchApi<ChallengeModule[]>(`/o/${slug}/admin/modules`),
  ]);
  return <ChallengeImport modules={modules} names={challenges.map((challenge) => challenge.name)} />;
}
