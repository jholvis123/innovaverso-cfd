'use client';

import { type ColumnOption, type ListShape, plural } from '@innovaverso/contracts';
import { FileSpreadsheet } from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { useOrgPath } from '@/components/org-context';
import { Button } from '@/components/ui/button';
import { Field, Input, Select, Textarea } from '@/components/ui/field';
import { FilePicker } from '@/components/ui/file-picker';
import { Notice } from '@/components/ui/notice';
import { Panel, PanelTitle } from '@/components/ui/panel';
import { Table } from '@/components/ui/table';
import { api } from '@/lib/api';
import { toNumber } from '@/lib/number';
import { useSubmit } from '@/lib/use-submit';
import { FormError } from './form-error';

/** Una lista que llegó de una hoja de cálculo, y qué se entendió de sus columnas. */
export interface LoadedList<C extends string> {
  name: string;
  rows: string[][];
  shape: ListShape<C>;
}

/** Primer paso: una hoja de Excel, un CSV o celdas pegadas. */
export function ListSource(props: { intro: ReactNode; onRead: (name: string, rows: string[][]) => void }) {
  const { intro, onRead } = props;
  const path = useOrgPath();
  const [pasted, setPasted] = useState('');
  const read = useSubmit(async (file: File, name: string) => {
    const form = new FormData();
    form.set('file', file);
    onRead(name, (await api.post<{ rows: string[][] }>(`${path}/admin/lists`, form)).rows);
  });
  return (
    <Panel className="max-w-180">
      <PanelTitle>Elige tu lista</PanelTitle>
      <div className="mt-1.5 mb-4 text-muted">{intro}</div>
      <FilePicker
        icon={<FileSpreadsheet aria-hidden className="size-5" />}
        accept=".xlsx,.csv,.txt,.tsv"
        hint="Excel (.xlsx) o CSV, hasta 5 MB. El archivo no se guarda."
        disabled={read.pending}
        onPick={(file) => read.run(file, file.name)}
      >
        {read.pending ? 'Leyendo la lista…' : 'Elegir un archivo'}
      </FilePicker>
      <Field
        label="O pega las celdas aquí"
        hint="Cópialas en tu hoja de cálculo, con sus títulos si los tiene."
        className="mt-5"
      >
        <Textarea
          rows={6}
          value={pasted}
          onChange={(input) => setPasted(input.target.value)}
          className="font-mono text-note"
          spellCheck={false}
        />
      </Field>
      <div className="mt-4 flex flex-col items-start gap-4">
        <FormError error={read.error} />
        <Button
          disabled={!pasted.trim()}
          pending={read.pending}
          onClick={() => read.run(new File([pasted], 'lista.txt', { type: 'text/plain' }), 'Celdas pegadas')}
        >
          Usar lo que pegué
        </Button>
      </div>
    </Panel>
  );
}

/** Segundo paso: qué es cada columna y dónde empiezan los datos. */
export function ListReview<C extends string>(props: {
  list: LoadedList<C>;
  options: ColumnOption<C>[];
  firstRowLabel: string;
  disabled: boolean;
  onShape: (shape: ListShape<C>) => void;
  onBack: () => void;
}) {
  const { list, options, firstRowLabel, disabled, onShape, onBack } = props;
  const { name, rows, shape } = list;
  return (
    <Panel>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <PanelTitle>Revisa la lista</PanelTitle>
          <p className="mt-1 text-muted wrap-anywhere">
            {name}, {plural(rows.length, 'fila', 'filas')}. Di qué es cada columna.
          </p>
        </div>
        <Button size="sm" onClick={onBack} disabled={disabled}>
          Elegir otra lista
        </Button>
      </div>
      <Columns
        rows={rows}
        shape={shape}
        options={options}
        onChange={(columns) => onShape({ ...shape, columns })}
      />
      <Field
        label={firstRowLabel}
        hint="Lo que esté antes, como los títulos, no se usa."
        className="mt-5 max-w-80"
      >
        <Input
          type="number"
          inputMode="numeric"
          min={1}
          max={rows.length}
          value={shape.firstRow + 1}
          onChange={(input) => {
            const row = toNumber(input.target.value);
            if (row >= 1 && row <= rows.length) onShape({ ...shape, firstRow: Math.floor(row) - 1 });
          }}
          className="max-w-30"
        />
      </Field>
    </Panel>
  );
}

const previewRows = 8;

/** Las primeras filas tal como llegaron, con un selector sobre cada columna. */
function Columns<C extends string>(props: {
  rows: string[][];
  shape: ListShape<C>;
  options: ColumnOption<C>[];
  onChange: (columns: (C | null)[]) => void;
}) {
  const { rows, shape, options, onChange } = props;
  const from = Math.max(0, shape.firstRow - 1);
  const choose = (index: number, column: C | null) =>
    onChange(
      // Un dato sale de una sola columna: la que lo tenía lo suelta.
      shape.columns.map((old, position) => (position === index ? column : old === column ? null : old)),
    );
  return (
    <div className="mt-4">
      <Table
        caption="Primeras filas de la lista"
        head={
          <>
            <th scope="col" className="w-14 text-muted text-sm">
              Fila
            </th>
            {shape.columns.map((column, index) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: una columna es su posición
              <th key={index} scope="col" className="min-w-42">
                <Select
                  aria-label={`Qué es la columna ${index + 1}`}
                  value={column ?? ''}
                  onChange={(input) => choose(index, (input.target.value || null) as C | null)}
                  className="h-11 font-semibold"
                >
                  <option value="">No usar</option>
                  {options.map(({ value, label }) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </Select>
              </th>
            ))}
          </>
        }
      >
        {rows.slice(from, from + previewRows).map((cells, offset) => {
          const index = from + offset;
          return (
            <tr key={index} className={index < shape.firstRow ? 'text-muted line-through' : undefined}>
              <td className="text-muted">{index + 1}</td>
              {shape.columns.map((column, position) => (
                <td
                  // biome-ignore lint/suspicious/noArrayIndexKey: una columna es su posición
                  key={position}
                  className={column === null ? 'text-muted' : 'font-semibold'}
                >
                  <span className="line-clamp-2 wrap-anywhere">{cells[position]}</span>
                </td>
              ))}
            </tr>
          );
        })}
      </Table>
    </div>
  );
}

const maxProblems = 12;

/** Lo que hay que corregir en la lista, fila por fila. */
export function ListProblems({ intro, problems }: { intro: string; problems: string[] }) {
  return (
    <Notice tone="bad">
      <p>{intro}</p>
      <ul className="mt-1.5 list-disc pl-5 font-normal">
        {problems.slice(0, maxProblems).map((text) => (
          <li key={text}>{text}</li>
        ))}
      </ul>
      {problems.length > maxProblems && (
        <p className="mt-1.5 font-normal">
          Y {plural(problems.length - maxProblems, 'fila más', 'filas más')}.
        </p>
      )}
    </Notice>
  );
}

/** «Fila 7: el nombre es muy corto. No existe esa división.» */
export const rowProblems = (items: { row: number; problems: string[] }[]): string[] =>
  items.flatMap(({ row, problems }) => (problems.length > 0 ? `Fila ${row}: ${problems.join('. ')}.` : []));

export const lowerFirst = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);
