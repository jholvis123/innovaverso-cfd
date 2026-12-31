import type { AdminEvent, AdminInvitation } from '@innovaverso/contracts';
import type { Metadata } from 'next';
import { AdminHeading } from '@/components/admin/admin-heading';
import { InvitationsView } from '@/components/admin/invitations-view';
import { fetchApi, requireMember } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Invitaciones' };

export default async function InvitationsPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await requireMember((await params).slug, 'admin');
  const [invitations, event] = await Promise.all([
    fetchApi<AdminInvitation[]>(`/o/${slug}/admin/invitations`),
    fetchApi<AdminEvent>(`/o/${slug}/admin/event`),
  ]);
  return (
    <>
      <AdminHeading
        title="Invitaciones"
        intro="Enlaces para sumar participantes o personas que te ayuden a organizar."
      />
      <InvitationsView initial={invitations} joinCode={event.joinCode} />
    </>
  );
}
