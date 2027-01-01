import type { ComponentProps, ReactNode } from 'react';
import { cn } from '@/lib/cn';

/** Tabla con desplazamiento propio en pantallas pequeñas. */
export function Table(props: {
  caption: string;
  head: ReactNode;
  children: ReactNode;
  /** Sin caja: para usarla dentro de un panel. */
  bare?: boolean;
  className?: string;
}) {
  const { caption, head, children, bare, className } = props;
  return (
    <section
      // Con el teclado también hace falta poder desplazar una tabla ancha.
      // biome-ignore lint/a11y/noNoninteractiveTabindex: zona con desplazamiento propio
      tabIndex={0}
      aria-label={caption}
      // `relative`: el texto solo para lectores de pantalla no ensancha la página.
      className={cn('relative overflow-x-auto', !bare && 'rounded-[18px] border border-line bg-card')}
    >
      <table
        className={cn(
          'tnum w-full border-separate border-spacing-0 text-left',
          '[&_:is(td,th)]:border-line [&_:is(td,th)]:border-b [&_:is(td,th)]:px-4 [&_:is(td,th)]:py-2 [&_tbody_tr:last-child>*]:border-b-0',
          // Las filas elegidas se distinguen también por el fondo.
          '[&_tbody_tr:has(input:checked)>*]:bg-soft',
          bare && '[&_:is(td,th):first-child]:pl-0 [&_:is(td,th):last-child]:pr-0',
          className,
        )}
      >
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>{head}</tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </section>
  );
}

export function Th({ className, ...props }: ComponentProps<'th'>) {
  return <th scope="col" className={cn('h-11 font-semibold text-muted text-sm', className)} {...props} />;
}
