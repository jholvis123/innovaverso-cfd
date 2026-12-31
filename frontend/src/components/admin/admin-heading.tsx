import { ChevronLeft } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { Orbit } from '@/components/effects/orbit';

/** Título de una pantalla de administración, con sus acciones a la derecha. */
export function AdminHeading(props: {
  title: string;
  intro?: ReactNode;
  back?: { href: string; label: string };
  children?: ReactNode;
}) {
  const { title, intro, back, children } = props;
  return (
    <div className="admin-heading mb-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
      <Orbit />
      <div className="min-w-0">
        {back && (
          <Link
            href={back.href}
            className="flex min-h-11 w-max items-center gap-1.5 font-semibold text-accent hover:underline"
          >
            <ChevronLeft aria-hidden className="size-4.5" />
            {back.label}
          </Link>
        )}
        <h1 className="display text-[34px] leading-[1.1] wrap-anywhere sm:text-[42px]">{title}</h1>
        {intro && <div className="mt-1 max-w-[720px] text-muted">{intro}</div>}
      </div>
      {children && <div className="flex flex-wrap gap-2.5">{children}</div>}
    </div>
  );
}
