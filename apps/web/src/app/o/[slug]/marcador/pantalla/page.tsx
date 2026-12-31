import type { Scoreboard } from '@innovaverso/contracts';
import type { Metadata } from 'next';
import { ProjectorView } from '@/components/scoreboard/projector-view';
import { fetchApi, requireAudience } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Marcador para proyectar' };

export default async function ProjectorPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await requireAudience((await params).slug);
  return <ProjectorView initial={await fetchApi<Scoreboard>(`/o/${slug}/scoreboard`)} />;
}
