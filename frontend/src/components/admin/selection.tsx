'use client';

import { type ReactNode, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Notice } from '@/components/ui/notice';

/** Filas elegidas de una lista. Solo cuentan las que están a la vista: un filtro no deja elecciones escondidas. */
export function useSelection(visible: readonly string[]) {
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const ids = visible.filter((id) => selected.has(id));
  return {
    ids,
    has: (id: string) => selected.has(id),
    clear: () => setSelected(new Set()),
    toggle: (id: string, on: boolean) => {
      const next = new Set(selected);
      if (on) next.add(id);
      else next.delete(id);
      setSelected(next);
    },
    all: {
      checked: visible.length > 0 && ids.length === visible.length,
      some: ids.length > 0 && ids.length < visible.length,
      onChange: (on: boolean) => setSelected(new Set(on ? visible : [])),
    },
  };
}

export type Selection = ReturnType<typeof useSelection>;

/** Casilla de una fila o, con `some`, la que las elige todas. */
export function RowCheckbox(props: {
  label: string;
  checked: boolean;
  some?: boolean;
  onChange: (on: boolean) => void;
}) {
  const { label, checked, some = false, onChange } = props;
  return (
    <input
      type="checkbox"
      aria-label={label}
      className="block size-5"
      checked={checked}
      ref={(input) => {
        if (input) input.indeterminate = some;
      }}
      onChange={(event) => onChange(event.target.checked)}
    />
  );
}

/** Lo que se puede hacer con las filas elegidas. */
export function SelectionBar(props: {
  label: string;
  error?: string | undefined;
  onClear: () => void;
  children: ReactNode;
}) {
  const { label, error, onClear, children } = props;
  return (
    <div className="mb-4">
      <div className="flex flex-wrap items-center gap-2.5 rounded-[14px] border border-accent bg-soft py-2.5 pr-3 pl-5">
        <strong role="status" className="mr-auto font-bold">
          {label}
        </strong>
        {children}
        <Button size="sm" look="link" className="px-2" onClick={onClear}>
          Quitar selección
        </Button>
      </div>
      {error && (
        <Notice tone="bad" className="mt-2.5">
          {error}
        </Notice>
      )}
    </div>
  );
}
