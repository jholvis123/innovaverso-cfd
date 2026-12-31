import type { Announcement } from '@innovaverso/contracts';
import type { Metadata } from 'next';
import { AdminHeading } from '@/components/admin/admin-heading';
import { AnnouncementEditor } from '@/components/admin/announcement-editor';
import { fetchApi, requireMember } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Publicar avisos' };

export default async function AdminAnnouncementsPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await requireMember((await params).slug, 'admin');
  return (
    <>
      <AdminHeading
        title="Avisos"
        intro="Quienes tienen la página abierta los ven al momento. Los demás los encuentran en Avisos."
      />
      <AnnouncementEditor initial={await fetchApi<Announcement[]>(`/o/${slug}/announcements`)} />
    </>
  );
}
