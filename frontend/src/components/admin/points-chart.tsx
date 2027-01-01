'use client';

import { formatNumber, plural } from '@innovaverso/contracts';
import type { EChartsCoreOption } from 'echarts/core';
import { useCallback, useMemo, useState } from 'react';
import { Chart, type ChartColors, tooltipContent, tooltipStyle } from '@/components/charts/chart';
import { niceTicks } from '@/components/charts/scale';
import { useOrg } from '@/components/org-context';
import { Button } from '@/components/ui/button';
import { Panel, PanelTitle } from '@/components/ui/panel';
import { Table, Th } from '@/components/ui/table';

/** Cuántos equipos o personas quedaron entre `from` y `to` puntos. */
interface Bin {
  from: number;
  to: number;
  count: number;
}

/** Reparte los puntajes en tramos iguales de números redondos. El último tramo incluye su final. */
function binsOf(points: number[]): Bin[] {
  const ticks = niceTicks(Math.min(0, ...points), Math.max(...points), 7);
  return ticks.slice(1).map((to, index) => {
    const from = ticks[index]!;
    const isLast = index === ticks.length - 2;
    return {
      from,
      to,
      count: points.filter((value) => value >= from && (value < to || (isLast && value === to))).length,
    };
  });
}

const rangeOf = ({ from, to }: Bin) => `De ${formatNumber(from)} a ${formatNumber(to)} puntos`;

/** Cómo se repartieron los puntos: si casi todos avanzaron o si solo unos pocos lo lograron. */
export function PointsChart({ points }: { points: number[] }) {
  const byTeams = useOrg().event.mode === 'teams';
  const [asTable, setAsTable] = useState(false);
  const bins = useMemo(() => binsOf(points), [points]);
  const nameOf = (count: number) =>
    byTeams ? (count === 1 ? 'equipo' : 'equipos') : count === 1 ? 'persona' : 'personas';
  return (
    <Panel>
      {/* El botón es más alto que el título: sin el margen, no quedaría alineado con los otros paneles. */}
      <div className="-mt-2 flex flex-wrap items-center justify-between gap-x-3">
        <PanelTitle>Cómo se repartieron los puntos</PanelTitle>
        <Button look="link" size="sm" aria-pressed={asTable} onClick={() => setAsTable(!asTable)}>
          {asTable ? 'Ver gráfico' : 'Ver tabla'}
        </Button>
      </div>
      <p className="mb-3 text-muted">{byTeams ? 'Equipos' : 'Personas'} en cada tramo de puntos.</p>
      {asTable ? (
        <Table
          bare
          caption={`${byTeams ? 'Equipos' : 'Personas'} en cada tramo de puntos`}
          head={
            <>
              <Th>Tramo</Th>
              <Th className="text-right">{byTeams ? 'Equipos' : 'Personas'}</Th>
            </>
          }
        >
          {bins.map((bin) => (
            <tr key={bin.from}>
              <th scope="row" className="font-medium">
                {rangeOf(bin)}
              </th>
              <td className="text-right">{formatNumber(bin.count)}</td>
            </tr>
          ))}
        </Table>
      ) : (
        <Columns bins={bins} nameOf={nameOf} />
      )}
    </Panel>
  );
}

function Columns({ bins, nameOf }: { bins: Bin[]; nameOf: (count: number) => string }) {
  // biome-ignore lint/correctness/useExhaustiveDependencies: `nameOf` no cambia mientras se ve el informe
  const build = useCallback(
    (colors: ChartColors): EChartsCoreOption => {
      const ticks = niceTicks(0, Math.max(...bins.map((bin) => bin.count)));
      const axisLabel = {
        color: colors.muted,
        fontFamily: 'inherit',
        fontSize: 14,
        formatter: (value: number) => formatNumber(value),
      };
      return {
        animation: false,
        grid: { top: 10, bottom: 30, left: 40, right: 24, outerBoundsMode: 'none' },
        // Eje de puntos, no de nombres: cada columna ocupa su tramo y las marcas caen en los bordes.
        xAxis: {
          type: 'value',
          min: bins[0]!.from,
          max: bins.at(-1)!.to,
          interval: bins[0]!.to - bins[0]!.from,
          containShape: false,
          splitLine: { show: false },
          axisLine: { show: true, onZero: false, lineStyle: { color: colors.line } },
          axisTick: { show: false },
          axisLabel: { ...axisLabel, margin: 10, hideOverlap: true },
        },
        yAxis: {
          type: 'value',
          min: 0,
          max: ticks.at(-1),
          interval: ticks[1]! - ticks[0]!,
          axisLine: { show: false },
          axisTick: { show: false },
          splitLine: { lineStyle: { color: colors.line } },
          axisLabel,
        },
        tooltip: {
          trigger: 'axis',
          axisPointer: { type: 'line', lineStyle: { color: colors.field, type: 'solid', width: 1 } },
          ...tooltipStyle(colors),
          formatter: (items: { dataIndex: number }[]) => {
            const bin = bins[items[0]!.dataIndex]!;
            return tooltipContent(rangeOf(bin), [
              { name: nameOf(bin.count), value: formatNumber(bin.count), color: colors.accent },
            ]);
          },
        },
        series: [
          {
            type: 'bar',
            barWidth: '100%',
            data: bins.map((bin) => [(bin.from + bin.to) / 2, bin.count || '-']),
            // El borde del color del fondo separa las columnas.
            itemStyle: {
              color: colors.accent,
              borderColor: colors.card,
              borderWidth: 2,
              borderRadius: [5, 5, 0, 0],
            },
            emphasis: { disabled: true },
          },
        ],
      };
    },
    [bins],
  );
  const fullest = bins.reduce((best, bin) => (bin.count > best.count ? bin : best));
  const summary = `El tramo con más ${nameOf(2)} va de ${formatNumber(fullest.from)} a ${formatNumber(fullest.to)} puntos: ${plural(fullest.count, nameOf(1), nameOf(2))}.`;
  return <Chart build={build} label={summary} height={256} />;
}
