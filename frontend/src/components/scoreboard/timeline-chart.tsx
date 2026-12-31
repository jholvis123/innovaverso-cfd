'use client';

import { formatNumber, type Scoreboard } from '@innovaverso/contracts';
import type { EChartsCoreOption } from 'echarts/core';
import { useCallback, useMemo } from 'react';
import { Chart, type ChartColors, tooltipContent, tooltipStyle } from '@/components/charts/chart';
import { niceTicks, spread } from '@/components/charts/scale';
import { cn } from '@/lib/cn';
import { formatClock, formatShort, formatTick, timeTicks } from '@/lib/time';

const [top, bottom] = [12, 30];

interface Line {
  id: string;
  name: string;
  points: number;
  steps: [time: number, points: number][];
}

/** Puntos de los diez primeros a lo largo del evento. */
export function TimelineChart(props: {
  board: Scoreboard;
  timeZone: string;
  ownId: string | undefined;
  followedId: string | undefined;
  onFollow?: (id: string) => void;
  height?: number;
}) {
  const { board, timeZone, ownId, followedId, onFollow, height = 320 } = props;
  const { lines, start, end } = useMemo(() => readLines(board), [board]);
  const ticks = useMemo(() => {
    const values = lines.flatMap((line) => line.steps.map(([, points]) => points));
    return niceTicks(Math.min(0, ...values), Math.max(100, ...values));
  }, [lines]);

  const [lowest, highest] = [ticks[0]!, ticks.at(-1)!];
  const plot = height - top - bottom;
  const position = (points: number) => top + (1 - (points - lowest) / (highest - lowest)) * plot;
  const anchors = lines.map((line) => position(line.points));
  const gap = height > 400 ? 30 : 23;
  const places = spread(anchors, gap, top, height - bottom);

  const build = useCallback(
    (colors: ChartColors): EChartsCoreOption => {
      const colorOf = (id: string) =>
        id === ownId ? colors.good : id === followedId ? colors.accent : colors.muted;
      const isHighlighted = (id: string) => id === ownId || id === followedId;
      return {
        animation: false,
        grid: { top, bottom, left: 0, right: 0, outerBoundsMode: 'none' },
        xAxis: {
          type: 'value',
          min: start,
          max: end,
          axisLine: { show: false },
          axisTick: { show: false },
          splitLine: { show: false },
          axisLabel: {
            color: colors.muted,
            fontFamily: 'inherit',
            fontSize: 14,
            margin: 12,
            customValues: timeTicks(start, end, timeZone),
            formatter: (time: number) => formatTick(time, timeZone, end - start),
          },
        },
        yAxis: {
          type: 'value',
          min: lowest,
          max: highest,
          axisLine: { show: false },
          axisLabel: { show: false },
          splitLine: { lineStyle: { color: colors.line } },
          axisTick: { customValues: ticks, show: false },
          interval: ticks[1]! - ticks[0]!,
        },
        tooltip: {
          trigger: 'axis',
          axisPointer: {
            type: 'line',
            snap: false,
            lineStyle: { color: colors.muted, type: 'solid', width: 1 },
          },
          ...tooltipStyle(colors),
          formatter: (params: { axisValue: number | string }[]) => {
            const time = Number(params[0]?.axisValue ?? end);
            const rows = lines
              .map((line) => ({ line, points: pointsAt(line, time) }))
              .sort((a, b) => b.points - a.points);
            return tooltipContent(
              end - start > 86_400_000
                ? formatShort(new Date(time), timeZone)
                : formatClock(new Date(time), timeZone),
              rows.map(({ line, points }) => ({
                name: line.name,
                value: formatNumber(points),
                color: colorOf(line.id),
                strong: isHighlighted(line.id),
              })),
            );
          },
        },
        series: lines.map((line) => ({
          type: 'line',
          step: 'end',
          showSymbol: false,
          symbol: 'none',
          silent: true,
          data: line.steps,
          z: line.id === ownId ? 4 : line.id === followedId ? 3 : 2,
          lineStyle: {
            color: colorOf(line.id),
            width: line.id === ownId ? 3.5 : line.id === followedId ? 3 : 1.5,
            opacity: isHighlighted(line.id) ? 1 : 0.6,
            join: 'round',
          },
        })),
      };
    },
    [lines, start, end, ticks, lowest, highest, ownId, followedId, timeZone],
  );

  return (
    <div className="flex gap-2 rounded-[18px] border border-line bg-panel px-3 pt-4 pb-2 sm:gap-2.5 sm:px-6 sm:pt-6 sm:pb-3.5">
      <div aria-hidden className="tnum relative w-9 flex-none text-muted text-sm sm:w-11" style={{ height }}>
        {ticks.map((tick) => (
          <span key={tick} className="absolute right-0 -translate-y-1/2" style={{ top: position(tick) }}>
            {formatNumber(tick)}
          </span>
        ))}
      </div>
      <Chart build={build} label={describe(lines, ownId)} height={height} className="min-w-0 flex-1" />
      <svg
        aria-hidden
        width="16"
        height={height}
        fill="none"
        className="flex-none overflow-visible stroke-muted/55"
      >
        <path d={lines.map((_, index) => `M0 ${anchors[index]}L14 ${places[index]}`).join('')} />
      </svg>
      <ol
        aria-label="Los diez primeros"
        className="tnum relative w-[clamp(104px,17vw,206px)] flex-none text-note"
        style={{ height }}
      >
        {lines.map((line, index) => {
          const own = line.id === ownId;
          const followed = line.id === followedId;
          const content = (
            <>
              <span
                aria-hidden
                className={cn(
                  'h-[3px] w-3 flex-none rounded-full',
                  own ? 'bg-good' : followed ? 'bg-accent' : 'bg-transparent',
                )}
              />
              <span className="min-w-0 flex-1 truncate">{line.name}</span>
              <span className="max-sm:hidden">{formatNumber(line.points)}</span>
            </>
          );
          const row = cn(
            'flex w-full items-center gap-1.5 text-left leading-5.5 sm:gap-2',
            own || followed ? 'font-bold' : 'text-muted',
            height > 400 && 'text-lg',
          );
          return (
            <li key={line.id} className="absolute inset-x-0 -translate-y-1/2" style={{ top: places[index] }}>
              {onFollow && !own ? (
                <button
                  type="button"
                  aria-pressed={followed}
                  title={`Seguir a ${line.name}`}
                  onClick={() => onFollow(line.id)}
                  className={cn(row, 'hover:text-ink')}
                >
                  {content}
                </button>
              ) : (
                <span className={row}>{content}</span>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function readLines(board: Scoreboard): { lines: Line[]; start: number; end: number } {
  const start = Date.parse(board.event.startsAt);
  const until = Math.min(Date.parse(board.frozenAt ?? board.now), Date.parse(board.event.endsAt));
  const end = Math.max(until, start + 60_000);
  const lines = board.timeline.flatMap(({ teamId, steps }) => {
    const team = board.teams.find((item) => item.id === teamId);
    if (!team) return [];
    const points = steps.map(({ at, points }): [number, number] => [
      Math.min(end, Math.max(start, Date.parse(at))),
      points,
    ]);
    const last = points.at(-1)?.[1] ?? 0;
    const path: Line['steps'] = [[start, 0], ...points, [end, last]];
    return { id: team.id, name: team.name, points: team.points, steps: path };
  });
  return { lines, start, end };
}

const pointsAt = (line: Line, time: number) => line.steps.findLast(([at]) => at <= time)?.[1] ?? 0;

function describe(lines: Line[], ownId: string | undefined): string {
  if (lines.length === 0) return 'Todavía nadie suma puntos.';
  const own = lines.findIndex((line) => line.id === ownId);
  const first = `Puntos de los ${lines.length} primeros. Va primero ${lines[0]!.name} con ${formatNumber(lines[0]!.points)}`;
  return own > 0
    ? `${first}. Tu equipo está en el puesto ${own + 1} con ${formatNumber(lines[own]!.points)}.`
    : `${first}.`;
}
