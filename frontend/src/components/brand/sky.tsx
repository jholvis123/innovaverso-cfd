'use client';

import type { Accent, Theme } from '@innovaverso/contracts';
import { useEffect, useRef } from 'react';
import { Orbit } from '@/components/effects/orbit';
import { cn } from '@/lib/cn';
import { useBrand } from './theme';

const tints: Record<Accent, { sparkles: string[]; glow: string }> = {
  violet: { sparkles: ['#996bff', '#6e99ff', '#ff9bd2'], glow: '174, 148, 254' },
  garnet: { sparkles: ['#d65a7c', '#ff9db4', '#ffc9a8'], glow: '255, 120, 150' },
  terracotta: { sparkles: ['#e07a45', '#ffb48c', '#ffd9a0'], glow: '255, 150, 95' },
  cobalt: { sparkles: ['#5f8bf0', '#9dbdff', '#a8e4ff'], glow: '125, 165, 255' },
};
const lightTints: Record<Accent, { sparkles: string[]; glow: string }> = {
  violet: { sparkles: ['#7851ed', '#5932cb', '#6e99ff', '#ae94fe'], glow: '120, 81, 237' },
  garnet: { sparkles: ['#b3294f', '#8a1c3b', '#e08aa0', '#d65a7c'], glow: '179, 41, 79' },
  terracotta: { sparkles: ['#bd541c', '#943c10', '#e7a37d', '#e07a45'], glow: '189, 84, 28' },
  cobalt: { sparkles: ['#2f62dc', '#2347a5', '#8fb0f5', '#5f8bf0'], glow: '47, 98, 220' },
};

/**
 * El fondo se pinta una vez por tamaño. Las órbitas se mueven en una capa independiente.
 * Con `aside`, la galaxia queda a la derecha, para páginas con el contenido al centro.
 */
export function Sky({
  className,
  aside = false,
  backgroundOnly = false,
}: {
  className?: string;
  aside?: boolean;
  backgroundOnly?: boolean;
}) {
  const { accent, theme } = useBrand();
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current!;
    let size = '';
    const observer = new ResizeObserver(() => {
      const current = `${canvas.clientWidth}x${canvas.clientHeight}`;
      if (current === size) return;
      size = current;
      paint(canvas, accent, theme, aside, backgroundOnly);
    });
    observer.observe(canvas);
    return () => observer.disconnect();
  }, [accent, theme, aside, backgroundOnly]);

  return (
    <>
      <canvas
        ref={ref}
        aria-hidden
        className={cn('galaxy pointer-events-none absolute inset-0 size-full', className)}
      />
      {!backgroundOnly && <Orbit aside={aside} />}
    </>
  );
}

function paint(
  canvas: HTMLCanvasElement,
  accent: Accent,
  theme: Theme,
  aside: boolean,
  backgroundOnly: boolean,
): void {
  const [width, height] = [canvas.clientWidth, canvas.clientHeight];
  const context = canvas.getContext('2d');
  if (!context || !width || !height) return;
  const scale = Math.min(2, window.devicePixelRatio || 1, Math.sqrt(3_000_000 / (width * height)));
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  context.scale(canvas.width / width, canvas.height / height);

  const light = theme === 'light';
  const { sparkles, glow } = light ? lightTints[accent] : tints[accent];
  const colors = light ? sparkles : ['#ffffff', '#e6defa', ...sparkles];
  let seed = 11;
  const random = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  const dot = (x: number, y: number, radius: number, alpha: number, index: number) => {
    context.globalAlpha = alpha;
    context.fillStyle = colors[index % colors.length]!;
    context.beginPath();
    context.arc(x, y, radius, 0, 7);
    context.fill();
  };

  for (let i = 0; i < (width * height) / 1100; i++)
    dot(random() * width, random() * height, 0.4 + random() * 0.7, 0.12 + random() * 0.4, i);

  if (backgroundOnly) return;
  const wide = width > 700;
  const [cx, cy, radius] = wide
    ? [width * (aside ? 0.84 : 0.47), aside ? 150 : 84, 235]
    : [width * 0.8, 52, 118];
  const gradient = context.createRadialGradient(cx, cy, 0, cx, cy, radius * 0.55);
  gradient.addColorStop(0, `rgba(${glow}, ${light ? 0.3 : 0.5})`);
  gradient.addColorStop(1, `rgba(${glow}, 0)`);
  context.globalAlpha = 1;
  context.save();
  context.translate(cx, cy);
  context.rotate(-0.12);
  context.scale(1, 0.42);
  context.translate(-cx, -cy);
  context.fillStyle = gradient;
  context.fillRect(cx - radius, cy - radius, 2 * radius, 2 * radius);
  context.restore();

  for (let i = 0; i < (wide ? 3000 : 1300); i++) {
    const distance = random() ** 1.6 * radius;
    const angle = (i % 2) * Math.PI + (distance / radius) * 4.4 + (random() - 0.5) * 1.3;
    const x = Math.cos(angle) * distance + (random() - 0.5) * 9;
    const y = Math.sin(angle) * distance * 0.36 + (random() - 0.5) * 6;
    dot(
      cx + x + y * 0.12,
      cy + y - x * 0.12,
      0.35 + random() * 0.75,
      (1 - distance / radius) * 0.75 + 0.14,
      i,
    );
  }
}
