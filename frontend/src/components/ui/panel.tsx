import type { ComponentProps, ReactNode } from 'react';
import { cn } from '@/lib/cn';

export function Panel({ className, ...props }: ComponentProps<'section'>) {
  return (
    <section
      className={cn('min-w-0 rounded-[18px] border border-line bg-card p-5 sm:p-6.5', className)}
      {...props}
    />
  );
}

export function PanelTitle({ className, ...props }: ComponentProps<'h2'>) {
  return <h2 className={cn('display text-[22px] leading-[1.2]', className)} {...props} />;
}

/** Fila de cifras con una línea entre cada una. */
export function Figures({ items, className }: { items: Figure[]; className?: string }) {
  return (
    <dl
      className={cn(
        'tnum grid overflow-hidden rounded-[18px] border border-line bg-glow',
        items.length === 4 ? 'grid-cols-2 lg:grid-cols-4' : 'grid-cols-3',
        className,
      )}
    >
      {items.map(({ label, value, note }) => (
        <div
          key={label}
          className={cn(
            '-mt-px -ml-px min-w-0 border-line border-t border-l px-3 py-2.5 sm:px-6.5 sm:py-3.5',
            items.length === 4 && 'px-4 py-3 sm:px-6 sm:py-4',
          )}
        >
          <dt className="text-muted text-sm">{label}</dt>
          <dd className="font-bold text-lg leading-tight sm:text-[23px]">{value}</dd>
          {note && <dd className="text-muted text-note">{note}</dd>}
        </div>
      ))}
    </dl>
  );
}

export interface Figure {
  label: string;
  value: ReactNode;
  note?: ReactNode;
}
