import type { AdminChallengeRow, ChallengeModule } from '@innovaverso/contracts';
import type { Metadata } from 'next';
import { ModulesForm } from '@/components/admin/modules-form';
import { fetchApi, requireMember } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Módulos' };

export default async function ModulesPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await requireMember((await params).slug, 'author');
  const [modules, challenges] = await Promise.all([
    fetchApi<ChallengeModule[]>(`/o/${slug}/admin/modules`),
    fetchApi<AdminChallengeRow[]>(`/o/${slug}/admin/challenges`),
  ]);
  return <ModulesForm modules={modules} challenges={challenges} />;
}
