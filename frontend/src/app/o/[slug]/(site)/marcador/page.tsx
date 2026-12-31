import { isStaff, type Scoreboard } from '@innovaverso/contracts';
import type { Metadata } from 'next';
import { ScoreboardView } from '@/components/scoreboard/scoreboard-view';
import { fetchApi, requireAudience } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Marcador' };

export default async function ScoreboardPage(props: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ real?: string }>;
}) {
  const { slug, event, viewer, now } = await requireAudience((await props.params).slug);
  const frozen = !!event.freezeAt && event.freezeAt <= now;
  const live = frozen && isStaff(viewer?.role) && (await props.searchParams).real === '1';
  const board = await fetchApi<Scoreboard>(`/o/${slug}/scoreboard${live ? '?live=1' : ''}`);
  return <ScoreboardView key={String(live)} initial={board} live={live} />;
}
