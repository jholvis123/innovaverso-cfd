'use client';

import { type LiveMessage, plural, type Scoreboard } from '@innovaverso/contracts';
import { Maximize } from 'lucide-react';
import { useState } from 'react';
import { ThemeToggle } from '@/components/brand/theme';
import { useLive } from '@/components/live/live-provider';
import { useOrg } from '@/components/org-context';
import { useCountdown } from '@/components/site/countdown';
import { OrgMark } from '@/components/site/site-header';
import { ButtonLink, IconButton } from '@/components/ui/button';
import { Empty, Notice } from '@/components/ui/notice';
import { formatClock } from '@/lib/time';
import { useNow } from '@/lib/use-now';
import { RankingTable } from './ranking-table';
import { TimelineChart } from './timeline-chart';
import { useRanking, useScoreboard } from './use-scoreboard';

function ProjectorClock() {
  const countdown = useCountdown();
  return (
    <p className="tnum text-right">
      <span className="block text-lg text-muted">{countdown.label}</span>
      <span className="display block text-[42px] leading-none sm:text-[56px]">{countdown.value}</span>
    </p>
  );
}

/** Marcador para un proyector: letra grande, sin menús y con el último acierto a la vista. */
export function ProjectorView({ initial }: { initial: Scoreboard }) {
  const { event, timeZone } = useOrg();
  // Es la pantalla que mira toda la sala y suele haber una: no espera como los demás.
  const board = useScoreboard(initial, { longest: 1000 });
  const { found } = useRanking(board, '', '');
  const now = useNow(initial.now, 30_000);
  const [last, setLast] = useState<Extract<LiveMessage, { type: 'solve' }>>();
  useLive((message) => message.type === 'solve' && setLast(message));
  const scored = board.teams.some((team) => team.position !== null);
  const solves = board.teams.reduce((sum, team) => sum + team.solved.length, 0);

  return (
    <main id="contenido" className="mx-auto min-h-dvh max-w-[1720px] p-5 sm:p-8">
      <div className="flex flex-wrap items-center justify-between gap-x-10 gap-y-4">
        <OrgMark />
        <div className="flex items-center gap-2.5">
          <ThemeToggle />
          <IconButton
            label="Pantalla completa"
            onClick={() =>
              document.fullscreenElement
                ? document.exitFullscreen()
                : document.documentElement.requestFullscreen()
            }
          >
            <Maximize aria-hidden className="size-5" />
          </IconButton>
          <ButtonLink href="/marcador" size="sm">
            Salir
          </ButtonLink>
        </div>
      </div>
      <div className="mt-6 flex flex-wrap items-end justify-between gap-x-10 gap-y-3">
        <h1 className="display text-[42px] leading-[1.05] sm:text-[60px]">{event.name}</h1>
        <ProjectorClock />
      </div>
      <p role="status" className="mt-3 min-h-8 text-xl">
        {last ? (
          <>
            <strong className="font-bold text-good">{last.team}</strong> resolvió «{last.challenge}»
          </>
        ) : (
          <span className="text-muted">
            {plural(
              board.teams.length,
              event.mode === 'teams' ? 'equipo' : 'persona',
              event.mode === 'teams' ? 'equipos' : 'personas',
            )}{' '}
            y {plural(solves, 'acierto', 'aciertos')}
          </span>
        )}
      </p>
      {board.frozenAt && (
        <Notice className="mt-3 text-lg">
          Marcador congelado a las {formatClock(board.frozenAt, timeZone)}. El resultado se verá al final.
        </Notice>
      )}
      <div className="mt-5 flex flex-col gap-5">
        {scored ? (
          <TimelineChart
            board={board}
            timeZone={timeZone}
            ownId={undefined}
            followedId={board.timeline[0]?.teamId}
            height={420}
          />
        ) : (
          <Empty>El primer acierto aparecerá aquí al momento.</Empty>
        )}
        {found.length > 0 && (
          <RankingTable
            board={board}
            teams={found.slice(0, 10)}
            mode={event.mode}
            now={now}
            ownId={undefined}
            linked={false}
            large
          />
        )}
      </div>
    </main>
  );
}
