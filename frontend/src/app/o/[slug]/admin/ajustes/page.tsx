import type { AdminEvent, EventListItem } from '@innovaverso/contracts';
import type { Metadata } from 'next';
import { AdminHeading } from '@/components/admin/admin-heading';
import { SettingsForm } from '@/components/admin/settings-form';
import { fetchApi, requireMember } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Ajustes del evento' };

export default async function SettingsPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await requireMember((await params).slug, 'admin');
  const [event, events] = await Promise.all([
    fetchApi<AdminEvent>(`/o/${slug}/admin/event`),
    fetchApi<EventListItem[]>(`/o/${slug}/admin/events`),
  ]);
  const current = events.find(({ id }) => id === event.id);
  return (
    <>
      <AdminHeading title="Ajustes del evento" intro="Los cambios se ven al momento en la página." />
      <SettingsForm
        key={event.id}
        event={event}
        isModeLocked={!!current && current.teams + current.people > 0}
      />
    </>
  );
}
