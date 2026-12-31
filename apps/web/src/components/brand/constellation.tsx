import { cn } from '@/lib/cn';

export interface Star {
  id: string;
  lit: boolean;
}

type Point = [x: number, y: number];

/** Posición de cada estrella, en porcentaje. Sale del nombre, así una categoría conserva siempre su dibujo. */
function shape(name: string, count: number): Point[] {
  if (count === 1) return [[50, 50]];
  let seed = 7;
  for (const letter of name) seed = (seed * 31 + letter.codePointAt(0)!) % 2147483647;
  const random = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  random();
  const startsLow = random() > 0.5;
  const step = 92 / (count - 1);
  return Array.from({ length: count }, (_, index) => {
    const low = (index % 2 === 0) === startsLow;
    const shift = index === 0 || index === count - 1 ? 0 : (random() - 0.5) * step * 0.3;
    return [round(4 + index * step + shift), round(low ? 62 + random() * 26 : 12 + random() * 24)];
  });
}

/** Todas las estrellas en espiral, como los brazos de la galaxia. */
function spiral(count: number): Point[] {
  const turn = Math.min(0.82, 14 / count);
  return Array.from({ length: count }, (_, index) => {
    const angle = index * turn + 0.4;
    const distance = 13 + (index * 35) / Math.max(1, count - 1);
    return [round(50 + Math.cos(angle) * distance), round(50 + Math.sin(angle) * distance)];
  });
}

const round = (value: number) => Math.round(value * 10) / 10;

/** Los retos de una categoría dibujados como constelación: cada uno que se resuelve enciende su estrella. */
export function Constellation(props: {
  name: string;
  stars: Star[];
  all?: boolean;
  /** Estrella recién encendida. */
  freshId?: string | undefined;
  className?: string;
}) {
  const { name, stars, all, freshId, className } = props;
  const points = all ? spiral(stars.length) : shape(name, stars.length);
  const small = all || stars.length > 7;
  const segments = (lit: boolean) =>
    stars
      .slice(1)
      .map((star, index) => {
        if ((star.lit && stars[index]!.lit) !== lit) return '';
        return `M${points[index]!.join(' ')}L${points[index + 1]!.join(' ')}`;
      })
      .join('');
  return (
    <span aria-hidden className={cn('relative block', className)}>
      <svg
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        fill="none"
        role="presentation"
        className="absolute inset-0 size-full overflow-visible"
      >
        <path
          d={segments(false)}
          vectorEffect="non-scaling-stroke"
          strokeDasharray="2 5"
          className="stroke-muted/50 stroke-[1.2px]"
        />
        <path
          d={segments(true)}
          vectorEffect="non-scaling-stroke"
          className={cn('stroke-[1.8px]', freshId ? 'stroke-good' : 'stroke-accent')}
        />
      </svg>
      {stars.map((star, index) => (
        <span
          key={star.id}
          className="star"
          data-lit={star.lit || undefined}
          data-small={small || undefined}
          data-fresh={star.id === freshId || undefined}
          style={{ left: `${points[index]![0]}%`, top: `${points[index]![1]}%` }}
        />
      ))}
    </span>
  );
}
