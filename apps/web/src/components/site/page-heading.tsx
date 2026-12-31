import type { ReactNode } from 'react';
import { Sky } from '@/components/brand/sky';

/** Encabezado de una página: título grande sobre el cielo y, a la derecha, cifras o acciones. */
export function PageHeading(props: { above?: ReactNode; title: string; children?: ReactNode }) {
  const { above, title, children } = props;
  return (
    <section className="relative overflow-hidden">
      <Sky />
      <div className="wrap relative flex flex-wrap items-end justify-between gap-x-10 gap-y-5 pt-7 pb-7 sm:pt-8.5">
        <div className="min-w-0">
          {above && <div className="font-semibold text-accent">{above}</div>}
          <h1 className="display text-[38px] leading-[1.08] wrap-anywhere sm:text-[55px]">{title}</h1>
        </div>
        {children}
      </div>
    </section>
  );
}
