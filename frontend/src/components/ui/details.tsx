import type { ComponentProps, ReactNode } from 'react';

/** Algo que no todos necesitan ver: se abre al pulsar su título. */
export function Details({ summary, children, ...props }: ComponentProps<'details'> & { summary: ReactNode }) {
  return (
    <details {...props}>
      <summary className="min-h-11 content-center font-semibold underline decoration-field underline-offset-[5px]">
        {summary}
      </summary>
      {children}
    </details>
  );
}
