import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

const tones = {
  good: 'bg-good-soft text-good',
  bad: 'bg-bad-soft text-bad',
  info: 'bg-soft',
} as const;

/** Mensaje dentro de la página: el resultado de una acción o algo que conviene saber. */
export function Notice(props: {
  tone?: keyof typeof tones;
  children: ReactNode;
  className?: string;
  action?: ReactNode;
}) {
  const { tone = 'info', children, className, action } = props;
  return (
    <div
      role={tone === 'info' ? undefined : tone === 'bad' ? 'alert' : 'status'}
      className={cn(
        'flex flex-wrap items-center justify-between gap-x-6 gap-y-3 rounded-[14px] px-4.5 py-3.5',
        tone !== 'info' && 'font-semibold',
        tones[tone],
        className,
      )}
    >
      <div className="min-w-0 flex-1 basis-60">{children}</div>
      {action}
    </div>
  );
}

/** Lo que se ve cuando todavía no hay nada que mostrar. */
export function Empty(props: { children: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div
      className={cn(
        'flex flex-wrap items-center gap-4.5 rounded-[18px] border border-muted border-dashed p-7',
        props.className,
      )}
    >
      <div className="min-w-0 flex-1 basis-60">{props.children}</div>
      {props.action}
    </div>
  );
}
