'use client';

import {
  type Credentials,
  formatNumber,
  formErrors,
  guessColumns,
  type ListedPerson,
  listPeople,
  newPeopleSchema,
  type PeopleListContext,
  type PersonColumn,
  personColumns,
  plural,
} from '@innovaverso/contracts';
import { useMemo, useState } from 'react';
import { useOrg, useOrgPath } from '@/components/org-context';
import { Button } from '@/components/ui/button';
import { Details } from '@/components/ui/details';
import { Checkbox } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { Panel, PanelTitle } from '@/components/ui/panel';
import { Table } from '@/components/ui/table';
import { ApiError, api } from '@/lib/api';
import { useSubmit } from '@/lib/use-submit';
import { FormError } from './form-error';
import { ListProblems, ListReview, ListSource, type LoadedList, lowerFirst, rowProblems } from './list-steps';

/** Crea cuentas con una hoja de Excel, un CSV o celdas pegadas. Antes de crearlas muestra qué se entendió. */
export function PeopleImport(props: { teams: string[]; onCreated: (people: Credentials[]) => void }) {
  const { teams, onCreated } = props;
  const { event, fields } = useOrg();
  const context: PeopleListContext = useMemo(
    () => ({ mode: event.mode, divisions: event.divisions, fields: fields.person }),
    [event, fields],
  );
  const [list, setList] = useState<LoadedList<PersonColumn> | null>(null);
  const options = personColumns(context);
  if (list)
    return <Review list={list} context={context} teams={teams} onList={setList} onCreated={onCreated} />;
  return (
    <ListSource
      intro={
        <>
          Una fila por persona. Basta con una columna de nombres; también puede llevar{' '}
          {options
            .filter(({ value }) => value !== 'name')
            .map(({ label }) => label.toLowerCase())
            .join(', ')}
          . En el siguiente paso eliges qué es cada columna.
        </>
      }
      onRead={(name, rows) => setList({ name, rows, shape: guessColumns(rows, options) })}
    />
  );
}

function Review(props: {
  list: LoadedList<PersonColumn>;
  context: PeopleListContext;
  teams: string[];
  onList: (list: LoadedList<PersonColumn> | null) => void;
  onCreated: (people: Credentials[]) => void;
}) {
  const { list, context, teams, onList, onCreated } = props;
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
  const hasName = shape.columns.includes('name') || shape.columns.includes('surname');
  const tooMany = ready.length > 500;
  const newTeams = countNewTeams(ready, teams);
  const problems = [...rowProblems(people), ...failed];
  return (
    <div className="flex flex-col gap-5">
      <ListReview
        list={list}
        options={personColumns(context)}
        firstRowLabel="Primera fila con una persona"
        disabled={create.pending}
        onShape={(next) => {
          create.clear();
          setFailed([]);
          onList({ ...list, shape: next });
        }}
        onBack={() => onList(null)}
      />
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
          <ListProblems
            intro={
              wrong.length > 0
                ? `${plural(wrong.length, 'fila tiene', 'filas tienen')} algo por corregir:`
                : 'No se creó ninguna cuenta:'
            }
            problems={problems}
          />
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

function Result({ people, context }: { people: ListedPerson[]; context: PeopleListContext }) {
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
