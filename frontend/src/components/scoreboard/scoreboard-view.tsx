'use client';

import { formatNumber, isStaff, plural, type Scoreboard } from '@innovaverso/contracts';
import { Projector } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Sky } from '@/components/brand/sky';
import { useOrg } from '@/components/org-context';
import { useCountdown } from '@/components/site/countdown';
import { Button, ButtonLink } from '@/components/ui/button';
import { Field, Input, Segments } from '@/components/ui/field';
import { Empty, Notice } from '@/components/ui/notice';
import { type Figure, Figures } from '@/components/ui/panel';
import { formatClock } from '@/lib/time';
import { useNow } from '@/lib/use-now';
import { RankingTable } from './ranking-table';
import { TimelineChart } from './timeline-chart';
import { useRanking, useScoreboard } from './use-scoreboard';

const [firstRows, moreRows] = [10, 50];

export function ScoreboardView({ initial, live }: { initial: Scoreboard; live: boolean }) {
  const { event, viewer, timeZone } = useOrg();
  const board = useScoreboard(initial, { live });
  const now = useNow(initial.now, 30_000);
  const [search, setSearch] = useState('');
  const [divisionId, setDivisionId] = useState('');
  const [limit, setLimit] = useState(firstRows);
  const [followed, setFollowed] = useState<string>();

  const ownId = viewer?.team?.id;
  const { division, found } = useRanking(board, divisionId, search);
  const visible = found.slice(0, limit);
  const own = division.find((team) => team.id === ownId);
  const noun = event.mode === 'teams' ? 'equipos' : 'participantes';
  const scored = board.teams.some((team) => team.position !== null);
  // Sin elegir a nadie, se sigue a quien va primero.
  const leader = board.timeline.find((line) => line.teamId !== ownId)?.teamId;
  const followedId = board.timeline.some((line) => line.teamId === followed) ? followed : leader;

  return (
    <>
      <section aria-label="Evolución de los diez primeros" className="relative overflow-hidden">
        <Sky />
        <div className="wrap relative pt-7 sm:pt-8.5">
          <div className="flex flex-wrap items-end justify-between gap-x-10 gap-y-5">
            <div className="min-w-0">
              <p className="font-semibold text-accent">{event.name}</p>
              <h1 className="display text-[38px] leading-[1.08] sm:text-[55px]">Marcador</h1>
            </div>
            <StandingFigures board={board} ownId={ownId} />
          </div>
          {board.frozenAt && (
            <Notice
              className="mt-5"
              action={
                isStaff(viewer?.role) && (
                  <ButtonLink size="sm" href="/marcador?real=1">
                    Ver los puntos reales
                  </ButtonLink>
                )
              }
            >
              El marcador quedó congelado a las {formatClock(board.frozenAt, timeZone)}. Los aciertos siguen
              contando y se verán cuando la organización lo descongele.
            </Notice>
          )}
          {live && (
            <Notice
              className="mt-5"
              action={
                <ButtonLink size="sm" href="/marcador">
                  Ver como los participantes
                </ButtonLink>
              }
            >
              Estos son los puntos reales. Los participantes ven el marcador congelado.
            </Notice>
          )}
          <div className="mt-7">
            {scored ? (
              <TimelineChart
                board={board}
                timeZone={timeZone}
                ownId={ownId}
                followedId={followedId}
                onFollow={setFollowed}
              />
            ) : (
              <Empty className="bg-panel">
                {event.phase === 'upcoming'
                  ? 'El evento todavía no empieza. Aquí verás cómo avanza cada quien.'
                  : 'Todavía nadie suma puntos. El primer acierto aparecerá aquí al momento.'}
              </Empty>
            )}
          </div>
        </div>
      </section>

      <div className="wrap pt-5.5">
        <div className="mb-4 flex flex-wrap items-end gap-x-4.5 gap-y-3">
          <Field
            label={event.mode === 'teams' ? 'Buscar equipo' : 'Buscar participante'}
            small
            className="max-w-95 flex-1 basis-52"
          >
            <Input
              type="search"
              className="h-11.5"
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                setLimit(firstRows);
              }}
            />
          </Field>
          {board.divisions.length > 0 && (
            <Segments
              label="División"
              value={divisionId}
              onChange={(id) => {
                setDivisionId(id);
                setLimit(firstRows);
              }}
              options={[
                { value: '', label: 'Todas' },
                ...board.divisions.map(({ id, name }) => ({ value: id, label: name })),
              ]}
            />
          )}
          {(search || divisionId) && (
            <Button
              look="link"
              onClick={() => {
                setDivisionId('');
                setSearch('');
                setLimit(firstRows);
              }}
            >
              Limpiar filtros
            </Button>
          )}
          <ButtonLink href="/marcador/pantalla" className="ml-auto max-sm:ml-0">
            <Projector aria-hidden className="size-5" />
            Modo pantalla para proyectar
          </ButtonLink>
        </div>
        {visible.length > 0 ? (
          <RankingTable
            board={board}
            teams={own && !search && !visible.includes(own) ? [...visible, own] : visible}
            mode={event.mode}
            now={now}
            ownId={ownId}
            followedId={scored ? followedId : undefined}
            showOverall={!!divisionId}
            linked={!!viewer?.role}
          />
        ) : (
          <Empty>
            {search
              ? 'Nadie coincide con la búsqueda.'
              : event.mode === 'teams'
                ? 'Todavía no hay equipos.'
                : 'Todavía no hay participantes.'}
          </Empty>
        )}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-x-6 gap-y-3 text-muted">
          <span>
            {scored && 'Pulsa un nombre del gráfico para seguir su línea. '}
            En caso de empate, va delante quien llegó antes.
          </span>
          {found.length > firstRows && (
            <Button
              className="text-ink"
              onClick={() => setLimit(limit >= found.length ? firstRows : limit + moreRows)}
            >
              {limit >= found.length
                ? 'Ver solo los 10 primeros'
                : found.length - limit <= moreRows
                  ? `Ver los ${formatNumber(found.length)} ${noun}`
                  : `Ver ${moreRows} más`}
            </Button>
          )}
        </div>
      </div>
    </>
  );
}

/** El reloj se actualiza cada segundo sin volver a renderizar el gráfico y la clasificación. */
function StandingFigures({ board, ownId }: { board: Scoreboard; ownId: string | undefined }) {
  const countdown = useCountdown();
  const stats = useMemo(() => standing(board, ownId), [board, ownId]);
  return <Figures className="max-sm:w-full" items={[countdown, ...stats]} />;
}

/** Tu puesto y lo que falta para el siguiente; sin equipo, los totales. */
function standing(board: Scoreboard, ownId: string | undefined): Figure[] {
  const index = board.teams.findIndex((team) => team.id === ownId);
  const own = board.teams[index];
  if (!own) {
    const solves = board.teams.reduce((sum, team) => sum + team.solved.length, 0);
    return [
      { label: 'En juego', value: formatNumber(board.teams.length) },
      { label: 'Aciertos', value: formatNumber(solves) },
    ];
  }
  const ahead = board.teams[index - 1];
  return [
    { label: 'Tu puesto', value: own.position ? `${own.position}.º de ${board.teams.length}` : 'Sin puntos' },
    own.position === 1 || !ahead
      ? { label: 'Puntos', value: formatNumber(own.points) }
      : {
          label: own.position ? `Para el ${own.position - 1}.º` : 'Puntos',
          value: own.position
            ? plural(ahead.points - own.points, 'punto', 'puntos')
            : formatNumber(own.points),
        },
  ];
}
