import type { Announcement } from '@innovaverso/contracts';
import type { Metadata } from 'next';
import { AnnouncementList } from '@/components/site/announcement-list';
import { PageHeading } from '@/components/site/page-heading';
import { fetchApi, requireMember } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Avisos' };

export default async function AnnouncementsPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug, event } = await requireMember((await params).slug);
  return (
    <>
      <PageHeading above={event.name} title="Avisos" />
      <div className="wrap">
        <AnnouncementList initial={await fetchApi<Announcement[]>(`/o/${slug}/announcements`)} />
      </div>
    </>
  );
}
