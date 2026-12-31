import type { AdminEvent, Overview } from '@innovaverso/contracts';
import type { Metadata } from 'next';
import { OverviewView } from '@/components/admin/overview-view';
import { fetchApi, requireMember } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Resumen' };

export default async function OverviewPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await requireMember((await params).slug, 'author');
  const [overview, event] = await Promise.all([
    fetchApi<Overview>(`/o/${slug}/admin/overview`),
    fetchApi<AdminEvent>(`/o/${slug}/admin/event`),
  ]);
  return <OverviewView initial={overview} joinCode={event.joinCode} />;
}
