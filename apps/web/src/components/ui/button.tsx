import { cva, type VariantProps } from 'class-variance-authority';
import Link from 'next/link';
import type { ComponentProps } from 'react';
import { cn } from '@/lib/cn';

const button = cva(
  'inline-flex items-center justify-center gap-2.5 rounded-[10px] border font-semibold no-underline disabled:cursor-not-allowed disabled:opacity-50 [&_svg]:flex-none',
  {
    variants: {
      look: {
        primary: 'border-fill bg-fill text-white not-disabled:hover:brightness-115',
        plain: 'border-line bg-panel not-disabled:hover:border-accent',
        danger: 'border-bad bg-bad-soft text-bad not-disabled:hover:brightness-110',
        link: 'border-transparent px-0 underline decoration-field underline-offset-[5px] hover:decoration-accent',
      },
      size: { md: 'min-h-12 px-5', sm: 'min-h-11 px-4' },
    },
    compoundVariants: [{ look: 'link', class: 'px-0' }],
    defaultVariants: { look: 'plain', size: 'md' },
  },
);

type Look = VariantProps<typeof button>;

export function Button(props: ComponentProps<'button'> & Look & { pending?: boolean }) {
  const { look, size, pending, className, disabled, type = 'button', ...rest } = props;
  return (
    <button
      type={type}
      disabled={disabled || pending}
      aria-busy={pending || undefined}
      className={cn(button({ look, size }), className)}
      {...rest}
    />
  );
}

export function ButtonLink(props: ComponentProps<typeof Link> & Look) {
  const { look, size, className, ...rest } = props;
  return <Link className={cn(button({ look, size }), className)} {...rest} />;
}

/** Enlace a otra dirección o a un archivo: no pasa por la navegación interna. */
export function ButtonAnchor(props: ComponentProps<'a'> & Look) {
  const { look, size, className, children, ...rest } = props;
  return (
    <a className={cn(button({ look, size }), className)} {...rest}>
      {children}
    </a>
  );
}

export function IconButton(props: ComponentProps<'button'> & { label: string }) {
  const { label, className, type = 'button', ...rest } = props;
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      className={cn(
        'grid size-11 flex-none place-items-center rounded-full bg-soft hover:text-accent disabled:opacity-50',
        className,
      )}
      {...rest}
    />
  );
}
