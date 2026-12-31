'use client';

import { formatNumber, type Overview, plural } from '@innovaverso/contracts';
import type { EChartsCoreOption } from 'echarts/core';
import { useCallback, useState } from 'react';
import { Chart, type ChartColors, tooltipContent, tooltipStyle } from '@/components/charts/chart';
import { niceTicks } from '@/components/charts/scale';
import { useOrg } from '@/components/org-context';
import { Button } from '@/components/ui/button';
import { Panel, PanelTitle } from '@/components/ui/panel';
import { Table, Th } from '@/components/ui/table';
import { formatDuration, formatTick } from '@/lib/time';

type Rhythm = Overview['rhythm'];

/** Aciertos y fallos a lo largo del evento, en columnas del mismo tiempo cada una. */
export function RhythmChart({ rhythm }: { rhythm: Rhythm }) {
  const { timeZone } = useOrg();
  const [asTable, setAsTable] = useState(false);
  const first = rhythm[0];
  if (!first || rhythm.every((column) => column.correct + column.incorrect === 0))
    return (
      <Panel>
        <PanelTitle className="flex min-h-11 items-center">Ritmo de envíos</PanelTitle>
        <p className="mt-1 text-muted">
          Cuando lleguen respuestas, aquí verás cuántas se envían en cada momento del evento.
        </p>
      </Panel>
    );
  const span = Date.parse(rhythm.at(-1)!.to) - Date.parse(first.from);
  const label = (date: string) => formatTick(Date.parse(date), timeZone, span);
  return (
    <Panel>
      <div className="flex flex-wrap items-center justify-between gap-x-3">
        <PanelTitle>Envíos cada {stepOf(first)}</PanelTitle>
        <Button look="link" size="sm" aria-pressed={asTable} onClick={() => setAsTable(!asTable)}>
          {asTable ? 'Ver gráfico' : 'Ver tabla'}
        </Button>
      </div>
      {asTable ? (
        <Table
          bare
          caption="Aciertos y fallos en cada tramo"
          head={
            <>
              <Th>Desde</Th>
              <Th className="text-right">Aciertos</Th>
              <Th className="text-right">Fallos</Th>
            </>
          }
        >
          {rhythm.map((column) => (
            <tr key={column.from}>
              <th scope="row" className="font-medium">
                {label(column.from)}
              </th>
              <td className="text-right">{formatNumber(column.correct)}</td>
              <td className="text-right">{formatNumber(column.incorrect)}</td>
            </tr>
          ))}
        </Table>
      ) : (
        <>
          <div className="mt-1 mb-3 flex gap-4.5 text-muted text-note">
            <span className="flex items-center gap-2">
              <span aria-hidden className="size-3 rounded-[3px] bg-good" />
              Aciertos
            </span>
            <span className="flex items-center gap-2">
              <span aria-hidden className="size-3 rounded-[3px] bg-field" />
              Fallos
            </span>
          </div>
          <Columns rhythm={rhythm} label={label} />
        </>
      )}
    </Panel>
  );
}

/** Duración de una columna. La última puede estar a medias: se mira la primera, salvo que sea la única. */
const stepOf = (column: Rhythm[number]) =>
  formatDuration(Math.ceil((Date.parse(column.to) - Date.parse(column.from)) / 60_000) * 60_000);

function Columns({ rhythm, label }: { rhythm: Rhythm; label: (date: string) => string }) {
  // biome-ignore lint/correctness/useExhaustiveDependencies: `label` solo depende de los mismos datos
  const build = useCallback(
    (colors: ChartColors): EChartsCoreOption => {
      const ticks = niceTicks(0, Math.max(4, ...rhythm.map((column) => column.correct + column.incorrect)));
      const series = (value: (column: Rhythm[number]) => number, color: string, onTop: boolean) => ({
        type: 'bar',
        stack: 'envíos',
        barWidth: '62%',
        barMaxWidth: 26,
        data: rhythm.map((column) => ({
          value: value(column) || '-',
          itemStyle: { borderRadius: onTop || column.incorrect === 0 ? [5, 5, 0, 0] : 0 },
        })),
        // El borde del color del fondo separa los dos tramos de la columna.
        itemStyle: { color, borderColor: colors.card, borderWidth: 2 },
        emphasis: { disabled: true },
      });
      return {
        animation: false,
        grid: { top: 10, bottom: 30, left: 40, right: 14, outerBoundsMode: 'none' },
        xAxis: {
          type: 'category',
          data: rhythm.map((column) => label(column.from)),
          axisLine: { lineStyle: { color: colors.line } },
          axisTick: { show: false },
          axisLabel: {
            color: colors.muted,
            fontFamily: 'inherit',
            fontSize: 14,
            margin: 10,
            // Caben unas seis horas sin que se toquen.
            interval: Math.ceil(rhythm.length / 6) - 1,
          },
        },
        yAxis: {
          type: 'value',
          min: 0,
          max: ticks.at(-1),
          interval: ticks[1]! - ticks[0]!,
          splitLine: { lineStyle: { color: colors.line } },
          axisLabel: {
            color: colors.muted,
            fontFamily: 'inherit',
            fontSize: 14,
            formatter: (value: number) => formatNumber(value),
          },
        },
        tooltip: {
          trigger: 'axis',
          axisPointer: { type: 'shadow', shadowStyle: { color: colors.line, opacity: 0.35 } },
          ...tooltipStyle(colors),
          formatter: (items: { dataIndex: number }[]) => {
            const column = rhythm[items[0]!.dataIndex]!;
            return tooltipContent(`${label(column.from)} a ${label(column.to)}`, [
              {
                name: column.correct === 1 ? 'acierto' : 'aciertos',
                value: formatNumber(column.correct),
                color: colors.good,
              },
              {
                name: column.incorrect === 1 ? 'fallo' : 'fallos',
                value: formatNumber(column.incorrect),
                color: colors.field,
              },
            ]);
          },
        },
        series: [
          series((column) => column.correct, colors.good, false),
          series((column) => column.incorrect, colors.field, true),
        ],
      };
    },
    [rhythm],
  );
  const busiest = rhythm.reduce((best, column) =>
    column.correct + column.incorrect > best.correct + best.incorrect ? column : best,
  );
  const summary = `El momento con más envíos fue desde ${label(busiest.from)}: ${plural(busiest.correct, 'acierto', 'aciertos')} y ${plural(busiest.incorrect, 'fallo', 'fallos')}.`;
  return <Chart build={build} label={summary} height={256} />;
}
