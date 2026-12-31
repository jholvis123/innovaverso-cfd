import { playCue } from './sound';

/** Una sola explosión por respuesta aceptada. Vive fuera del diálogo para no recortarse. */
export function celebrate() {
  playCue('solved');
  if (document.hidden || matchMedia('(prefers-reduced-motion: reduce)').matches || !Element.prototype.animate)
    return;
  const layer = document.createElement('div');
  layer.className = 'solve-burst';
  layer.setAttribute('aria-hidden', 'true');
  const focus = document.activeElement?.getBoundingClientRect();
  const x = focus?.width ? focus.left + focus.width / 2 : innerWidth / 2;
  const y = focus?.height ? focus.top + focus.height / 2 : innerHeight * 0.6;
  layer.style.left = `${Math.min(innerWidth * 0.82, Math.max(innerWidth * 0.18, x))}px`;
  layer.style.top = `${Math.min(innerHeight * 0.85, Math.max(innerHeight * 0.25, y))}px`;
  document.body.append(layer);
  const sparks = innerWidth < 640 ? 38 : 72;
  const colors = ['var(--accent)', '#66efcc', '#ffcf70', '#ff8acd', '#9bdfff', 'var(--star)'];
  for (let i = 0; i < sparks; i++) {
    const spark = layer.appendChild(document.createElement('i'));
    const angle = i * 2.4;
    const radius = (0.2 + Math.random() * 0.8) * Math.min(480, innerWidth * 0.69);
    const dx = radius * Math.cos(angle);
    const dy = radius * Math.sin(angle) - 115;
    spark.style.background = colors[i % colors.length]!;
    spark.animate(
      [
        { transform: 'translate(0,0) scale(.4)', opacity: 0 },
        { transform: `translate(${dx * 0.54}px,${dy * 0.61}px) rotate(80deg)`, opacity: 1, offset: 0.22 },
        { transform: `translate(${dx * 0.91}px,${dy}px) rotate(175deg)`, opacity: 1, offset: 0.58 },
        { transform: `translate(${dx}px,${dy + 140}px) rotate(300deg) scale(.35)`, opacity: 0 },
      ],
      { duration: 950 + Math.random() * 650, delay: Math.random() * 95, fill: 'both' },
    );
  }
  setTimeout(() => layer.remove(), 1750);
}
