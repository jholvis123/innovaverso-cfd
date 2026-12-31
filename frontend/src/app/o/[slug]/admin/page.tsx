import { type AdminEvent, hasRole, type Overview } from '@innovaverso/contracts';
import type { Metadata } from 'next';
import { OverviewView } from '@/components/admin/overview-view';
import { fetchApi, requireMember } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Resumen' };

export default async function OverviewPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug, viewer, event } = await requireMember((await params).slug, 'author');
  const needsCode = hasRole(viewer.role, 'admin') && event.registration === 'code' && event.phase !== 'ended';
  const [overview, settings] = await Promise.all([
    fetchApi<Overview>(`/o/${slug}/admin/overview`),
    needsCode ? fetchApi<AdminEvent>(`/o/${slug}/admin/event`) : null,
  ]);
  return <OverviewView initial={overview} joinCode={settings?.joinCode ?? null} />;
}
