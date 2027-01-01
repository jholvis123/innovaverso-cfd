import { type AdminEvent, hasRole, type Overview } from '@innovaverso/contracts';
import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { OverviewView } from '@/components/admin/overview-view';
import { hiddenGuide } from '@/lib/hidden-guide';
import { fetchApi, requireMember } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Resumen' };

export default async function OverviewPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug, viewer, event } = await requireMember((await params).slug, 'author');
  const organizes = hasRole(viewer.role, 'admin') && event.phase !== 'ended';
  const [overview, settings, saved] = await Promise.all([
    fetchApi<Overview>(`/o/${slug}/admin/overview`),
    organizes && event.registration === 'code' ? fetchApi<AdminEvent>(`/o/${slug}/admin/event`) : null,
    cookies(),
  ]);
  return (
    <OverviewView
      initial={overview}
      joinCode={settings?.joinCode ?? null}
      guide={organizes && !saved.has(hiddenGuide)}
    />
  );
}
