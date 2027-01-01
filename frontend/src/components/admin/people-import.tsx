'use client';

import {
  availableColumns,
  type Credentials,
  formatNumber,
  formErrors,
  guessColumns,
  type ListColumn,
  type ListContext,
  type ListedPerson,
  type ListShape,
  listPeople,
  newPeopleSchema,
  plural,
} from '@innovaverso/contracts';
import { FileSpreadsheet } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useOrg, useOrgPath } from '@/components/org-context';
import { Button } from '@/components/ui/button';
import { Details } from '@/components/ui/details';
import { Checkbox, Field, Input, Select, Textarea } from '@/components/ui/field';
import { FilePicker } from '@/components/ui/file-picker';
import { Notice } from '@/components/ui/notice';
import { Panel, PanelTitle } from '@/components/ui/panel';
import { Table } from '@/components/ui/table';
import { ApiError, api } from '@/lib/api';
import { toNumber } from '@/lib/number';
import { useSubmit } from '@/lib/use-submit';
import { FormError } from './form-error';

const previewRows = 8;
const maxProblems = 12;

/** Crea cuentas con una hoja de Excel, un CSV o celdas pegadas. Antes de crearlas muestra qué se entendió. */
export function PeopleImport(props: { teams: string[]; onCreated: (people: Credentials[]) => void }) {
  const { teams, onCreated } = props;
  const { event, fields } = useOrg();
  const path = useOrgPath();
  const context: ListContext = useMemo(
    () => ({ mode: event.mode, divisions: event.divisions, fields: fields.person }),
    [event, fields],
  );
  const [pasted, setPasted] = useState('');
  const [list, setList] = useState<{ name: string; rows: string[][]; shape: ListShape } | null>(null);

  const read = useSubmit(async (file: File, name: string) => {
    const form = new FormData();
    form.set('file', file);
    const { rows } = await api.post<{ rows: string[][] }>(`${path}/admin/lists`, form);
    setList({ name, rows, shape: guessColumns(rows, context) });
  });

  if (list)
    return (
      <Review
        list={list}
        context={context}
        teams={teams}
        onShape={(shape) => setList({ ...list, shape })}
        onBack={() => setList(null)}
        onCreated={onCreated}
      />
    );
  return (
    <Panel className="max-w-180">
      <PanelTitle>Elige tu lista</PanelTitle>
      <p className="mt-1.5 mb-4 text-muted">
        Una fila por persona. Basta con una columna de nombres; también puede llevar{' '}
        {availableColumns(context)
          .filter(({ value }) => !['ignore', 'name'].includes(value))
          .map(({ label }) => label.toLowerCase())
          .join(', ')}
        . En el siguiente paso eliges qué es cada columna.
      </p>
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

function Review(props: {
  list: { name: string; rows: string[][]; shape: ListShape };
  context: ListContext;
  teams: string[];
  onShape: (shape: ListShape) => void;
  onBack: () => void;
  onCreated: (people: Credentials[]) => void;
}) {
  const { list, context, teams, onShape, onBack, onCreated } = props;
  const { rows, shape } = list;
  const path = useOrgPath();
  const [skip, setSkip] = useState(false);
  const people = useMemo(() => checked(listPeople(rows, shape, context)), [rows, shape, context]);
  const wrong = people.filter(({ problems }) => problems.length > 0);
  const ready = people.filter(({ problems }) => problems.length === 0);
  const [failed, setFailed] = useState<string[]>([]);
  const create = useSubmit(async () => {
    setFailed([]);
    try {
      onCreated(
        await api.post<Credentials[]>(`${path}/admin/people`, { people: ready.map(({ person }) => person) }),
      );
    } catch (failure) {
      if (failure instanceof ApiError) setFailed(byRow(failure, ready));
      throw failure;
    }
  });
  const change = (next: Partial<ListShape>) => {
    create.clear();
    setFailed([]);
    onShape({ ...shape, ...next });
  };
  const hasName = shape.columns.includes('name') || shape.columns.includes('surname');
  const tooMany = ready.length > 500;
  const newTeams = countNewTeams(ready, teams);
  const problems = [...wrong.map(({ row, problems }) => `Fila ${row}: ${problems.join('. ')}.`), ...failed];
  return (
    <div className="flex flex-col gap-5">
      <Panel>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <PanelTitle>Revisa la lista</PanelTitle>
            <p className="mt-1 text-muted wrap-anywhere">
              {list.name}, {plural(rows.length, 'fila', 'filas')}. Di qué es cada columna.
            </p>
          </div>
          <Button size="sm" onClick={onBack} disabled={create.pending}>
            Elegir otra lista
          </Button>
        </div>
        <Columns rows={rows} shape={shape} context={context} onChange={(columns) => change({ columns })} />
        <Field
          label="Primera fila con una persona"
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
              if (row >= 1 && row <= rows.length) change({ firstRow: Math.floor(row) - 1 });
            }}
            className="max-w-30"
          />
        </Field>
      </Panel>
      <Panel className="flex flex-col gap-4">
        <PanelTitle>
          {ready.length === 0
            ? 'Todavía no hay cuentas que crear'
            : `Se ${ready.length === 1 ? 'creará' : 'crearán'} ${plural(ready.length, 'cuenta', 'cuentas')}${
                newTeams > 0 ? ` y ${plural(newTeams, 'equipo nuevo', 'equipos nuevos')}` : ''
              }`}
        </PanelTitle>
        {!hasName && <p>Elige en qué columna están los nombres.</p>}
        {ready.length > 0 && (
          <p className="text-muted wrap-anywhere">
            {ready
              .slice(0, 3)
              .map(({ person }) => person.displayName)
              .join(', ')}
            {ready.length > 3 && ` y ${formatNumber(ready.length - 3)} más`}.{' '}
            {!shape.columns.includes('username') && 'El usuario se crea con el nombre. '}
            {!shape.columns.includes('password') && 'La contraseña se crea sola y podrás descargarlas todas.'}
          </p>
        )}
        {hasName && problems.length > 0 && (
          <Notice tone="bad">
            <p>
              {wrong.length > 0
                ? `${plural(wrong.length, 'fila tiene', 'filas tienen')} algo por corregir:`
                : 'No se creó ninguna cuenta:'}
            </p>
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
        )}
        {hasName && wrong.length > 0 && ready.length > 0 && (
          <Checkbox checked={skip} onChange={(input) => setSkip(input.target.checked)}>
            Crear las demás y dejar {wrong.length === 1 ? 'esa fila' : 'esas filas'} fuera
          </Checkbox>
        )}
        {tooMany && (
          <Notice tone="bad">Añade como máximo 500 personas a la vez. Divide la lista en varias.</Notice>
        )}
        {failed.length === 0 && <FormError error={create.error} />}
        {create.pending && ready.length > 20 && (
          <p role="status" className="text-muted">
            Creando las cuentas. Con listas largas tarda unos segundos…
          </p>
        )}
        <Button
          look="primary"
          className="self-start"
          pending={create.pending}
          disabled={!hasName || ready.length === 0 || tooMany || (wrong.length > 0 && !skip)}
          onClick={create.run}
        >
          Crear {plural(ready.length, 'cuenta', 'cuentas')}
        </Button>
      </Panel>
      {ready.length > 0 && hasName && (
        <Details summary={`Ver cómo ${ready.length === 1 ? 'queda' : 'quedan'}`}>
          <Result people={ready} context={context} />
        </Details>
      )}
    </div>
  );
}

/** Las primeras filas tal como llegaron, con un selector sobre cada columna. */
function Columns(props: {
  rows: string[][];
  shape: ListShape;
  context: ListContext;
  onChange: (columns: ListColumn[]) => void;
}) {
  const { rows, shape, context, onChange } = props;
  const options = availableColumns(context);
  const from = Math.max(0, shape.firstRow - 1);
  const choose = (index: number, column: ListColumn) =>
    onChange(
      // Un dato sale de una sola columna: la que lo tenía lo suelta.
      shape.columns.map((old, position) =>
        position === index ? column : old === column && column !== 'ignore' ? 'ignore' : old,
      ),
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
                  value={column}
                  onChange={(input) => choose(index, input.target.value as ListColumn)}
                  className="h-11 font-semibold"
                >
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
                  className={column === 'ignore' ? 'text-muted' : 'font-semibold'}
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

function Result({ people, context }: { people: ListedPerson[]; context: ListContext }) {
  const used = {
    username: people.some(({ person }) => person.username),
    team: people.some(({ person }) => person.team),
    division: people.some(({ person }) => person.divisionId),
  };
  return (
    <div className="max-h-120 overflow-y-auto rounded-[18px]">
      <Table
        caption="Personas que se van a crear"
        head={
          <>
            <th scope="col" className="h-11 text-muted text-sm">
              Nombre
            </th>
            {used.username && <th scope="col">Usuario</th>}
            {used.team && <th scope="col">Equipo</th>}
            {used.division && <th scope="col">División</th>}
          </>
        }
      >
        {people.map(({ row, person }) => (
          <tr key={row}>
            <th scope="row" className="font-semibold wrap-anywhere">
              {person.displayName}
            </th>
            {used.username && <td>{person.username ?? '–'}</td>}
            {used.team && <td className="wrap-anywhere">{person.team ?? '–'}</td>}
            {used.division && (
              <td>{context.divisions.find(({ id }) => id === person.divisionId)?.name ?? '–'}</td>
            )}
          </tr>
        ))}
      </Table>
    </div>
  );
}

/** Añade a cada fila lo que la API rechazaría, para corregirlo antes de enviar. */
function checked(people: ListedPerson[]): ListedPerson[] {
  const found = new Map<number, string[]>();
  const add = (index: number, problem: string) => found.set(index, [...(found.get(index) ?? []), problem]);
  const errors = formErrors(newPeopleSchema, { people: people.map(({ person }) => person) });
  for (const [name, message] of Object.entries(errors)) {
    const [, index, field] = name.split('.');
    if (index) add(Number(index), `${labels[field ?? ''] ?? 'Datos'}: ${lowerFirst(message)}`);
  }
  const rowOf = new Map<string, number>();
  for (const [index, { row, person }] of people.entries()) {
    const username = person.username?.toLowerCase();
    if (!username) continue;
    const first = rowOf.get(username);
    if (first) add(index, `El usuario «${username}» ya está en la fila ${first}`);
    else rowOf.set(username, row);
  }
  return people.map((item, index) => ({
    ...item,
    problems: [...item.problems, ...(found.get(index) ?? [])],
  }));
}

const labels: Record<string, string> = {
  displayName: 'Nombre',
  username: 'Usuario',
  password: 'Contraseña',
  team: 'Equipo',
};
const lowerFirst = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);

/** Errores de la API con el número de fila de la hoja, que no es el mismo que el de la lista enviada. */
const byRow = (error: ApiError, sent: ListedPerson[]): string[] =>
  Object.entries(error.fields).flatMap(([name, message]) => {
    const row = sent[Number(/^people\.(\d+)\./.exec(name)?.[1])]?.row;
    return row ? `Fila ${row}: ${message}` : [];
  });

function countNewTeams(people: ListedPerson[], teams: string[]): number {
  const known = new Set(teams.map((name) => name.toLowerCase()));
  const names = people.flatMap(({ person }) => person.team?.toLowerCase() ?? []);
  return new Set(names.filter((name) => !known.has(name))).size;
}
