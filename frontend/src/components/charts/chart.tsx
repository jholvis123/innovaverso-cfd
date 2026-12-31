'use client';

import type { EChartsCoreOption, EChartsType } from 'echarts/core';
import { useEffect, useRef, useState } from 'react';
import { useBrand } from '@/components/brand/theme';
import { cn } from '@/lib/cn';

const tokens = ['bg', 'panel', 'card', 'line', 'ink', 'muted', 'field', 'accent', 'good'] as const;
export type ChartColors = Record<(typeof tokens)[number], string>;

/** Los gráficos necesitan los colores ya resueltos: se leen de la página cada vez que cambia el aspecto. */
function readColors(element: HTMLElement): ChartColors {
  const style = getComputedStyle(element);
  return Object.fromEntries(
    tokens.map((token) => [token, style.getPropertyValue(`--${token}`).trim()]),
  ) as ChartColors;
}

/** Dibuja un gráfico de ECharts con los colores de la página. `label` lo describe con palabras. */
export function Chart(props: {
  /** Debe conservar su identidad mientras no cambien los datos. */
  build: (colors: ChartColors) => EChartsCoreOption;
  label: string;
  height: number;
  className?: string;
}) {
  const { build, label, height, className } = props;
  const { accent, theme } = useBrand();
  const ref = useRef<HTMLDivElement>(null);
  const [chart, setChart] = useState<EChartsType | null>(null);

  useEffect(() => {
    const element = ref.current!;
    let instance: EChartsType | null = null;
    let disposed = false;
    const observer = new ResizeObserver(() => {
      if (
        instance &&
        (instance.getWidth() !== element.clientWidth || instance.getHeight() !== element.clientHeight)
      )
        instance.resize();
    });
    const visible = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return;
        visible.disconnect();
        import('./echarts')
          .then(({ init }) => {
            if (disposed) return;
            instance = init(element, null, { renderer: 'svg' });
            observer.observe(element);
            setChart(instance);
          })
          .catch(() => {
            if (!disposed) element.textContent = 'No se pudo cargar el gráfico. Actualiza la página.';
          });
      },
      { rootMargin: '200px' },
    );
    visible.observe(element);
    return () => {
      disposed = true;
      visible.disconnect();
      observer.disconnect();
      instance?.dispose();
    };
  }, []);

  // biome-ignore lint/correctness/useExhaustiveDependencies: el color y el aspecto cambian lo que lee readColors
  useEffect(() => {
    chart?.setOption(build(readColors(ref.current!)), { notMerge: true });
  }, [chart, build, accent, theme]);

  return (
    <div ref={ref} role="img" aria-label={label} style={{ height }} className={cn('w-full', className)} />
  );
}

export interface TooltipRow {
  name: string;
  value: string;
  color: string;
  strong?: boolean;
}

/** Contenido del globo. Los nombres los escriben los participantes: entran como texto, nunca como HTML. */
export function tooltipContent(title: string, rows: TooltipRow[]): HTMLElement {
  const box = document.createElement('div');
  const heading = box.appendChild(document.createElement('div'));
  heading.textContent = title;
  heading.style.opacity = '.75';
  for (const { name, value, color, strong } of rows) {
    const row = box.appendChild(document.createElement('div'));
    row.style.cssText = 'display:flex;align-items:center;gap:8px;line-height:1.55';
    if (strong) row.style.fontWeight = '700';
    const key = row.appendChild(document.createElement('span'));
    key.style.cssText = `width:14px;height:3px;border-radius:2px;background:${color}`;
    const amount = row.appendChild(document.createElement('strong'));
    amount.textContent = value;
    row.appendChild(document.createElement('span')).textContent = name;
  }
  return box;
}

export const tooltipStyle = (colors: ChartColors) => ({
  backgroundColor: colors.bg,
  borderColor: colors.line,
  borderWidth: 1,
  padding: [10, 14],
  textStyle: { color: colors.ink, fontFamily: 'inherit', fontSize: 14 },
  extraCssText: 'border-radius:12px;box-shadow:0 12px 40px rgb(0 0 0 / .35)',
});
