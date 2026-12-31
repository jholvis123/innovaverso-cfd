import type { AdminEvent, AdminTeam } from '@innovaverso/contracts';
import type { Metadata } from 'next';
import { AdminHeading } from '@/components/admin/admin-heading';
import { SettingsForm } from '@/components/admin/settings-form';
import { fetchApi, requireMember } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Ajustes del evento' };

export default async function SettingsPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await requireMember((await params).slug, 'admin');
  const [event, teams] = await Promise.all([
    fetchApi<AdminEvent>(`/o/${slug}/admin/event`),
    fetchApi<AdminTeam[]>(`/o/${slug}/admin/teams`),
  ]);
  return (
    <>
      <AdminHeading title="Ajustes del evento" intro="Los cambios se ven al momento en la página." />
      <SettingsForm key={event.id} event={event} hasTeams={teams.length > 0} />
    </>
  );
}
