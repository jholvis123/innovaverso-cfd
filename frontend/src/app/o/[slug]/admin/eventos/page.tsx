import type { EventListItem } from '@innovaverso/contracts';
import type { Metadata } from 'next';
import { EventsView } from '@/components/admin/events-view';
import { fetchApi, requireMember } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Todos los eventos' };

export default async function EventsPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await requireMember((await params).slug, 'admin');
  return <EventsView events={await fetchApi<EventListItem[]>(`/o/${slug}/admin/events`)} />;
}
