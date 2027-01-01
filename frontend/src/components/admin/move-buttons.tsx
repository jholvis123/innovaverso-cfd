import { ArrowDown, ArrowUp } from 'lucide-react';
import type { MouseEvent } from 'react';
import { IconButton } from '@/components/ui/button';

/** La misma lista, con un elemento en otro puesto. */
export function moved<T>(list: readonly T[], from: number, to: number): T[] {
  const next = [...list];
  next.splice(to, 0, ...next.splice(from, 1));
  return next;
}

/** Sube o baja un elemento de una lista. */
export function MoveButtons(props: {
  name: string;
  index: number;
  total: number;
  onMove: (to: number) => void;
}) {
  const { name, index, total, onMove } = props;
  const move = (to: number) => (click: MouseEvent<HTMLButtonElement>) => {
    const button = click.currentTarget;
    onMove(to);
    // Al cambiar de sitio, la fila pierde el foco: se devuelve al mismo botón.
    requestAnimationFrame(() => button.focus());
  };
  return (
    <>
      <IconButton label={`Subir ${name}`} disabled={index === 0} onClick={move(index - 1)}>
        <ArrowUp aria-hidden className="size-4.5" />
      </IconButton>
      <IconButton label={`Bajar ${name}`} disabled={index === total - 1} onClick={move(index + 1)}>
        <ArrowDown aria-hidden className="size-4.5" />
      </IconButton>
    </>
  );
}
