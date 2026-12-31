'use client';

import Form from 'next/form';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import type { ReactNode } from 'react';
import { Button } from './button';
import { Field, Input } from './field';

/** Búsqueda en una lista larga: el texto y los filtros quedan en la dirección de la página. */
export function SearchForm(props: {
  action: string;
  /** Datos en los que se busca. */
  placeholder: string;
  /** Texto buscado. */
  value: string;
  /** Más filtros, con el nombre que llevan en la dirección. */
  children?: ReactNode;
  /** A la derecha: cuántos resultados hay. */
  status?: ReactNode;
}) {
  const { action, placeholder, value, children, status } = props;
  const params = useSearchParams();
  return (
    <Form action={action} role="search" className="mb-4 flex flex-wrap items-end gap-x-4 gap-y-3">
      <Field label="Buscar" small className="max-w-95 flex-1 basis-60">
        {/* `key`: al volver atrás, el campo muestra otra vez lo que se buscó. */}
        <Input
          key={value}
          type="search"
          name="buscar"
          defaultValue={value}
          placeholder={placeholder}
          className="h-11.5"
        />
      </Field>
      {children}
      <Button type="submit" className="min-h-11.5">
        Buscar
      </Button>
      {params.size > 0 && (
        <Link
          href={action}
          className="flex min-h-11 items-center font-semibold text-accent underline underline-offset-4"
        >
          Limpiar filtros
        </Link>
      )}
      {status && (
        <span role="status" className="ml-auto flex min-h-11.5 items-center text-muted">
          {status}
        </span>
      )}
    </Form>
  );
}
