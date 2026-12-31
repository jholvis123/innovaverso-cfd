'use client';

import { useEffect, useRef } from 'react';

// Una sola textura de polvo por pantalla. El giro se compone en CSS.
function paintDust(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.clearRect(0, 0, 640, 640);
  ctx.fillStyle = 'white';
  for (let i = 0; i < 1500; i++) {
    const distance = Math.random();
    const radius = distance * 300;
    const angle = distance * 4.7 + ((i % 3) * Math.PI * 2) / 3 + Math.random() * 0.65;
    const size = i % 17 === 0 ? 5 : 2;
    ctx.globalAlpha = 1 - distance * 0.7;
    ctx.fillRect(320 + Math.cos(angle) * radius, 320 + Math.sin(angle) * radius, size, size);
  }
}

/** Giro de las órbitas en CSS. Solo se calcula el desplazamiento cuando se mueve el puntero. */
export function Orbit({ aside = false }: { aside?: boolean }) {
  const ref = useRef<HTMLSpanElement>(null);
  const dust = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const node = ref.current!;
    const section = node.parentElement!;
    if (node.closest('[inert]')) return;
    paintDust(dust.current!);
    const fine = matchMedia('(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)');
    const observer = new IntersectionObserver(([entry]) => {
      node.toggleAttribute('data-visible', Boolean(entry?.isIntersecting));
    });
    observer.observe(node);
    let frame = 0;
    const move = (event: PointerEvent) => {
      if (!fine.matches || frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        const rect = section.getBoundingClientRect();
        const x = (event.clientX - rect.left) / rect.width - 0.5;
        const y = (event.clientY - rect.top) / rect.height - 0.5;
        node.style.transform = `translate(${x * 52}px, ${y * 32}px)`;
      });
    };
    const reset = () => {
      cancelAnimationFrame(frame);
      frame = 0;
      node.style.transform = '';
    };
    section.addEventListener('pointermove', move);
    section.addEventListener('pointerleave', reset);
    return () => {
      reset();
      observer.disconnect();
      section.removeEventListener('pointermove', move);
      section.removeEventListener('pointerleave', reset);
    };
  }, []);
  return (
    <span ref={ref} aria-hidden className="cosmic-orbit" data-aside={aside}>
      <span className="orbit-plane">
        <span className="orbit-ring" />
        <span className="orbit-ring" />
        <span className="orbit-ring" />
        <canvas className="orbit-dust" ref={dust} width={640} height={640} />
      </span>
      <span className="orbit-core" />
      <span className="meteor" />
    </span>
  );
}
