'use client';

import { Pause, Play } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useBrand } from '@/components/brand/theme';

// Las tres siluetas comparten el mismo número de estrellas para poder interpolarlas.
const shapes = [
  'M-62 89V-87 M-62 -78 C-12 -127 17 -35 81 -82 L81 17 C17 65 -12 -27 -62 20 Z',
  'M-52 -17 V-42 A52 52 0 0 1 52 -42 V-17 M-64 -17 H64 Q78 -17 78 -3 V71 Q78 85 64 85 H-64 Q-78 85 -78 71 V-3 Q-78 -17 -64 -17 M0 40 V57 M0 40 A13 13 0 1 1 0.1 40',
  'M-61 -86 H61 Q60 19 0 28 Q-60 19 -61 -86 M-61 -67 H-99 Q-98 -6 -42 1 M61 -67 H99 Q98 -6 42 1 M0 28 V65 M-47 87 Q-41 65 0 65 Q41 65 47 87 Z',
];

function sample(d: string) {
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', d);
  const length = path.getTotalLength();
  return Array.from({ length: 420 }, (_, i) => path.getPointAtLength((i * length) / 420));
}

export function StarShow() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const advance = useRef(() => {});
  const syncPlayback = useRef(() => {});
  const [paused, setPaused] = useState(false);
  const pause = useRef(false);
  const { theme } = useBrand();
  useEffect(() => {
    const el = canvas.current!;
    const ctx = el.getContext('2d');
    if (!ctx) return;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    const points = shapes.map(sample);
    const dark = theme === 'dark';
    const palette = dark
      ? ['#a484ff', '#75caff', '#ff96e0', '#fffaff']
      : ['#6530cf', '#1959bf', '#b22488', '#452381'];
    const dust = Array.from({ length: 950 }, (_, i) => {
      const radius = Math.random() ** 0.72;
      return {
        radius,
        angle: radius * 5 + (i % 3) * 2.094 + Math.random() * 0.85,
        depth: Math.random() - 0.5,
      };
    });
    const halo = ctx.createRadialGradient(0, 0, 0, 0, 0, 195);
    halo.addColorStop(0, dark ? '#8141ff55' : '#966aff33');
    halo.addColorStop(1, '#784bff00');
    const flare = ctx.createRadialGradient(0, 0, 0, 0, 0, 24);
    flare.addColorStop(0, dark ? '#ffffff' : '#452381');
    flare.addColorStop(0.15, dark ? '#c5a4ff' : '#7041de');
    flare.addColorStop(1, '#723bff00');
    let time = 0,
      last = 0,
      frame = 0,
      visible = false,
      index = 0,
      elapsed = 0;
    let x = 0,
      y = 0,
      tx = 0,
      ty = 0;
    const render = () => {
      ctx.setTransform(el.width / 540, 0, 0, el.height / 400, el.width / 2, el.height / 2);
      ctx.clearRect(-270, -200, 540, 400);
      ctx.globalCompositeOperation = dark ? 'lighter' : 'source-over';
      ctx.globalAlpha = 1;
      ctx.fillStyle = halo;
      ctx.fillRect(-200, -200, 400, 400);
      ctx.save();
      ctx.translate(-x * 12, 96 - y * 10);
      ctx.rotate(-0.14 + x * 0.07);
      ctx.scale(1, 0.25 + y * 0.05);
      for (let i = 0; i < 3; i++) {
        ctx.strokeStyle = palette[i]!;
        ctx.globalAlpha = 0.42;
        ctx.beginPath();
        ctx.ellipse(0, 0, 245 - i * 31, 245 - i * 31, 0, time + i * 2, time + i * 2 + 4.8);
        ctx.stroke();
        const angle = time + i * 2 + 4.8;
        const radius = 245 - i * 31;
        ctx.save();
        ctx.translate(Math.cos(angle) * radius, Math.sin(angle) * radius);
        ctx.scale(1, 3);
        ctx.globalAlpha = 0.95;
        ctx.fillStyle = flare;
        ctx.fillRect(-24, -24, 48, 48);
        ctx.restore();
      }
      dust.forEach(({ radius, angle, depth }, i) => {
        const a = angle + time * (0.55 - radius * 0.3);
        const r = radius * 245;
        ctx.fillStyle = palette[i % 4]!;
        ctx.globalAlpha = (1 - radius * 0.75) * (0.7 + 0.3 * Math.sin(time * 2 + i));
        ctx.fillRect(Math.cos(a) * r, Math.sin(a) * r + depth * 34, 1.7, 7);
      });
      ctx.restore();
      ctx.translate(x * 32, -28 + y * 20 + Math.sin(time * 1.8) * 7);
      const t = Math.max(0, Math.min(1, (elapsed - 3) / 1.1));
      const mix = t * t * (3 - 2 * t);
      const scatter = Math.sin(mix * Math.PI);
      const next = points[(index + 1) % points.length]!;
      const tilt = x * 0.6 + Math.sin(time) * 0.19;
      const cos = Math.cos(tilt),
        sin = Math.sin(tilt);
      points[index]!.forEach((p, i) => {
        const q = next[i]!;
        const u = p.x + (q.x - p.x) * mix;
        const v = p.y + (q.y - p.y) * mix;
        const spread = 4 + scatter * 84;
        const px = u * cos + sin * v * 0.18 + Math.cos(i * 73 + time) * spread;
        const py = v + Math.sin(i * 55 + time) * spread + y * u * 0.14;
        ctx.fillStyle = palette[i % 4]!;
        ctx.globalAlpha = 0.9;
        ctx.fillRect(px - 1.5, py - 1.5, 3, 3);
        ctx.globalAlpha = 0.34;
        ctx.fillRect(px + Math.cos(i) * 12, py + Math.sin(i) * 12, 1.8, 1.8);
        if (i % 19 === 0) {
          ctx.globalAlpha = 0.6 + 0.4 * Math.sin(time * 3 + i);
          ctx.fillRect(px - 6, py, 12, 1);
          ctx.fillRect(px, py - 6, 1, 12);
        }
      });
    };
    const tick = (now: number) => {
      const dt = last ? Math.min((now - last) / 1000, 0.06) : 0;
      last = now;
      time += dt;
      elapsed += dt;
      if (elapsed >= 4.1) {
        index = (index + 1) % points.length;
        elapsed = 0;
      }
      x += (tx - x) * dt * 6;
      y += (ty - y) * dt * 6;
      render();
      frame = requestAnimationFrame(tick);
    };
    const sync = () => {
      cancelAnimationFrame(frame);
      last = 0;
      if (reduced.matches) {
        elapsed = 0;
        x = y = time = 0;
      }
      render();
      if (visible && !document.hidden && !pause.current && !reduced.matches)
        frame = requestAnimationFrame(tick);
    };
    advance.current = () => {
      if (reduced.matches || pause.current) {
        index = (index + 1) % points.length;
        elapsed = 0;
        render();
      } else elapsed = Math.max(3, elapsed);
    };
    const move = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse' || reduced.matches || pause.current) return;
      const rect = el.getBoundingClientRect();
      tx = (2 * (event.clientX - rect.left)) / rect.width - 1;
      ty = (2 * (event.clientY - rect.top)) / rect.height - 1;
    };
    const reset = () => {
      tx = ty = 0;
    };
    const observer = new IntersectionObserver(([entry]) => {
      visible = !!entry?.isIntersecting;
      sync();
    });
    observer.observe(el);
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerleave', reset);
    document.addEventListener('visibilitychange', sync);
    reduced.addEventListener('change', sync);
    syncPlayback.current = sync;
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerleave', reset);
      document.removeEventListener('visibilitychange', sync);
      reduced.removeEventListener('change', sync);
    };
  }, [theme]);
  return (
    <div className="star-show">
      <button type="button" aria-label="Cambiar figura de estrellas" onClick={() => advance.current()}>
        <canvas ref={canvas} width="1080" height="800" aria-hidden />
      </button>
      <button
        type="button"
        aria-label={paused ? 'Reanudar animación' : 'Pausar animación'}
        onClick={() => {
          pause.current = !paused;
          setPaused(!paused);
          syncPlayback.current();
        }}
      >
        {paused ? <Play size={16} /> : <Pause size={16} />}
      </button>
    </div>
  );
}
