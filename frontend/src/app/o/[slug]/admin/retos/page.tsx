import type { AdminChallengeRow, ChallengeModule } from '@innovaverso/contracts';
import type { Metadata } from 'next';
import { ChallengeTable } from '@/components/admin/challenge-table';
import { fetchApi, requireMember } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Administrar retos' };

export default async function AdminChallengesPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await requireMember((await params).slug, 'author');
  const [challenges, modules] = await Promise.all([
    fetchApi<AdminChallengeRow[]>(`/o/${slug}/admin/challenges`),
    fetchApi<ChallengeModule[]>(`/o/${slug}/admin/modules`),
  ]);
  return <ChallengeTable initial={challenges} modules={modules} />;
}
