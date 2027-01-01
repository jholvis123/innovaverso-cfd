'use client';

import { type ComponentProps, createContext, type ReactNode, useContext, useId } from 'react';
import { cn } from '@/lib/cn';

interface FieldInfo {
  id: string;
  describedBy: string | undefined;
  invalid: boolean;
}
const FieldContext = createContext<FieldInfo | null>(null);

/** Etiqueta, campo, ayuda y error, unidos también para los lectores de pantalla. */
export function Field(props: {
  label: ReactNode;
  hint?: ReactNode;
  error?: string | undefined;
  small?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const { label, hint, error, small, className, children } = props;
  const id = useId();
  const describedBy = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(' ') || undefined;
  return (
    <div className={cn('min-w-0', className)}>
      <label htmlFor={id} className={cn('block', small ? 'mb-1 text-sm font-semibold' : 'mb-1.5 font-bold')}>
        {label}
      </label>
      <FieldContext value={{ id, describedBy, invalid: !!error }}>{children}</FieldContext>
      {hint && (
        <p id={`${id}-hint`} className="mt-1.5 text-note text-muted">
          {hint}
        </p>
      )}
      <FieldError id={`${id}-error`}>{error}</FieldError>
    </div>
  );
}

export function FieldError({ id, children }: { id?: string; children: ReactNode }) {
  if (!children) return null;
  return (
    <p id={id} role="alert" className="mt-1.5 font-semibold text-bad">
      {children}
    </p>
  );
}

function useControl(props: { id?: string | undefined }) {
  const field = useContext(FieldContext);
  return {
    id: props.id ?? field?.id,
    'aria-describedby': field?.describedBy,
    'aria-invalid': field?.invalid || undefined,
  };
}

const control =
  'w-full min-w-0 rounded-[10px] border border-field bg-bg px-3.5 aria-invalid:border-bad disabled:opacity-60';

export function Input({ className, ...props }: ComponentProps<'input'>) {
  return <input {...useControl(props)} className={cn(control, 'h-12', className)} {...props} />;
}

export function Textarea({ className, ...props }: ComponentProps<'textarea'>) {
  return (
    <textarea
      rows={4}
      {...useControl(props)}
      className={cn(control, 'block resize-y py-3 leading-normal', className)}
      {...props}
    />
  );
}

export function Select({ className, ...props }: ComponentProps<'select'>) {
  return <select {...useControl(props)} className={cn(control, 'h-12 px-3', className)} {...props} />;
}

export function Checkbox({ children, className, ...props }: ComponentProps<'input'>) {
  return (
    <label className={cn('flex min-h-11 items-center gap-2.5', className)}>
      <input type="checkbox" className="size-5 flex-none" {...props} />
      <span>{children}</span>
    </label>
  );
}

export interface Option<T extends string> {
  value: T;
  label: string;
  detail?: string;
  icon?: ReactNode;
}

/** Opciones a la vista: se elige una sola. */
export function Choices<T extends string>(props: {
  legend: ReactNode;
  hint?: ReactNode;
  error?: string | undefined;
  value: T;
  options: readonly Option<T>[];
  onChange: (value: T) => void;
  /** Una por fila, para opciones con explicación. */
  stacked?: boolean;
  disabled?: boolean;
}) {
  const { legend, hint, error, value, options, onChange, stacked, disabled } = props;
  const id = useId();
  return (
    <fieldset
      disabled={disabled}
      className="group min-w-0"
      aria-describedby={hint ? `${id}-hint` : undefined}
    >
      <legend className="mb-2 font-bold">{legend}</legend>
      <div
        className={cn(
          'grid gap-2.5 group-disabled:opacity-60',
          stacked ? 'grid-cols-1' : 'grid-cols-[repeat(auto-fit,minmax(min(150px,100%),1fr))]',
        )}
      >
        {options.map((option) => (
          <label
            key={option.value}
            className="flex min-h-13 items-center gap-2.5 rounded-xl border border-line px-3.5 py-2 leading-snug hover:border-accent has-checked:border-accent has-checked:bg-soft has-focus-visible:outline-2 has-focus-visible:outline-offset-3 has-focus-visible:outline-accent"
          >
            <input
              type="radio"
              name={id}
              value={option.value}
              checked={option.value === value}
              onChange={() => onChange(option.value)}
              className="size-4.5 flex-none outline-none"
            />
            {option.icon}
            <span className="min-w-0">
              <span className="block font-semibold">{option.label}</span>
              {option.detail && <span className="block text-note text-muted">{option.detail}</span>}
            </span>
          </label>
        ))}
      </div>
      {hint && (
        <p id={`${id}-hint`} className="mt-1.5 text-note text-muted">
          {hint}
        </p>
      )}
      <FieldError>{error}</FieldError>
    </fieldset>
  );
}

/** Varias vistas del mismo contenido o filtros cortos, en una sola fila. */
export function Segments<T extends string>(props: {
  label: string;
  value: T;
  options: readonly { value: T; label: ReactNode }[];
  onChange: (value: T) => void;
  className?: string;
}) {
  const { label, value, options, onChange, className } = props;
  return (
    // biome-ignore lint/a11y/useSemanticElements: un fieldset añadiría una leyenda que ya da el contexto
    <div
      role="group"
      aria-label={label}
      className={cn(
        'scroll-row flex max-w-full gap-1 rounded-[14px] border border-line bg-panel p-1',
        className,
      )}
    >
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={option.value === value}
          onClick={() => onChange(option.value)}
          className="min-h-11 flex-none rounded-[10px] px-4 text-note font-semibold hover:text-accent aria-pressed:bg-fill aria-pressed:text-white"
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
