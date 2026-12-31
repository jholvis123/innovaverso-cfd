'use client';

import { useEffect, useRef } from 'react';

/** Giro de las órbitas en CSS. Solo se calcula el desplazamiento cuando se mueve el puntero. */
export function Orbit({ aside = false }: { aside?: boolean }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const node = ref.current!;
    const section = node.parentElement!;
    if (node.closest('[inert]')) return;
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
      </span>
      <span className="orbit-core" />
      <span className="meteor" />
    </span>
  );
}
