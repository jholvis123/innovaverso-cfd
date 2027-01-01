'use client';

import {
  type ChallengeColumn,
  type ChallengeInput,
  type ChallengeModule,
  challengeColumns,
  challengeInputSchema,
  formatNumber,
  formErrors,
  guessColumns,
  type ListedChallenge,
  listChallenges,
  normalizeText,
  plural,
} from '@innovaverso/contracts';
import { Download } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { useOrgPath } from '@/components/org-context';
import { Button } from '@/components/ui/button';
import { Details } from '@/components/ui/details';
import { Checkbox, Choices } from '@/components/ui/field';
import { Panel, PanelTitle } from '@/components/ui/panel';
import { Table, Th } from '@/components/ui/table';
import { useToast } from '@/components/ui/toast';
import { api } from '@/lib/api';
import { downloadCsv } from '@/lib/csv';
import { useSubmit } from '@/lib/use-submit';
import { AdminHeading } from './admin-heading';
import { FormError } from './form-error';
import { ListProblems, ListReview, ListSource, type LoadedList, lowerFirst, rowProblems } from './list-steps';

const example = [
  ['Nombre', 'Categoría', 'Puntos', 'Dificultad', 'Enunciado', 'Respuesta', 'Pistas', 'Etiquetas'],
  [
    'Cerca del cielo',
    'Cultura general',
    '100',
    'Fácil',
    '¿Qué ciudad boliviana, vecina de La Paz, está a más de 4.000 metros de altitud?',
    'El Alto',
    'Su nombre ya lo dice',
    'Bolivia, geografía',
  ],
  [
    'Cuenta binaria',
    'Lógica',
    '150',
    'Media',
    'Convierte 101010 a decimal.',
    '42 | cuarenta y dos',
    '',
    'números',
  ],
];

/** Crea retos con una hoja de Excel, un CSV o celdas pegadas. Antes muestra qué se entendió. */
export function ChallengeImport({ modules, names }: { modules: ChallengeModule[]; names: string[] }) {
  const [list, setList] = useState<LoadedList<ChallengeColumn> | null>(null);
  const options = challengeColumns(modules);
  return (
    <>
      <AdminHeading
        back={{ href: '/admin/retos', label: 'Retos' }}
        title="Retos desde una lista"
        intro="Para preguntas con respuesta escrita. Los archivos y los sitios web se añaden después, en cada reto."
      />
      {list ? (
        <Review list={list} modules={modules} names={names} onList={setList} />
      ) : (
        <ListSource
          intro={
            <>
              <p>
                Una fila por reto. Basta con el nombre y la respuesta; también puede llevar{' '}
                {new Intl.ListFormat('es').format(
                  options
                    .filter(({ value }) => value !== 'name' && value !== 'answers')
                    .map(({ label }) => label.toLowerCase()),
                )}
                .
              </p>
              <Button
                look="link"
                size="sm"
                className="text-ink"
                onClick={() => downloadCsv('retos-de-ejemplo.csv', example)}
              >
                <Download aria-hidden className="size-4.5" />
                Descargar una lista de ejemplo
              </Button>
            </>
          }
          onRead={(name, rows) => setList({ name, rows, shape: guessColumns(rows, options) })}
        />
      )}
    </>
  );
}

function Review(props: {
  list: LoadedList<ChallengeColumn>;
  modules: ChallengeModule[];
  names: string[];
  onList: (list: LoadedList<ChallengeColumn> | null) => void;
}) {
  const { list, modules, names, onList } = props;
  const { rows, shape } = list;
  const path = useOrgPath();
  const router = useRouter();
  const toast = useToast();
  const [state, setState] = useState<'draft' | 'visible'>('draft');
  const [tolerant, setTolerant] = useState(true);
  const [skip, setSkip] = useState(false);
  /** Los que ya se crearon, si una tanda posterior falló. */
  const [created, setCreated] = useState<string[]>([]);
  const challenges = useMemo(
    () => checked(listChallenges(rows, shape, { modules, state, tolerant }), [...names, ...created]),
    [rows, shape, modules, state, tolerant, names, created],
  );
  const problems = rowProblems(challenges);
  const ready = challenges.filter((item) => item.problems.length === 0).map((item) => item.challenge);
  const hasName = shape.columns.includes('name');
  const create = useSubmit(async () => {
    for (const batch of batches(ready)) {
      await api.post(`${path}/admin/challenges/import`, { challenges: batch });
      setCreated((done) => [...done, ...batch.map((challenge) => challenge.name)]);
    }
    toast(`${plural(ready.length, 'reto añadido', 'retos añadidos')}`);
    router.push('/admin/retos');
  });
  const amount = plural(ready.length, 'reto', 'retos');
  return (
    <div className="flex flex-col gap-5">
      <ListReview
        list={list}
        options={challengeColumns(modules)}
        firstRowLabel="Primera fila con un reto"
        disabled={create.pending}
        onShape={(next) => {
          create.clear();
          onList({ ...list, shape: next });
        }}
        onBack={() => onList(null)}
      />
      <Panel className="flex flex-col gap-4">
        <PanelTitle>
          {ready.length === 0
            ? 'Todavía no hay retos que crear'
            : `Se ${ready.length === 1 ? 'creará' : 'crearán'} ${amount}`}
        </PanelTitle>
        {!hasName && <p>Elige en qué columna están los nombres.</p>}
        <Choices
          legend="Cómo entran"
          value={state}
          onChange={setState}
          options={[
            { value: 'draft', label: 'Como borrador', detail: 'Los revisas y los publicas después.' },
            { value: 'visible', label: 'Publicados', detail: 'Los participantes los ven enseguida.' },
          ]}
        />
        <Checkbox checked={tolerant} onChange={(input) => setTolerant(input.target.checked)}>
          Aceptar las respuestas aunque cambien tildes o mayúsculas
        </Checkbox>
        {hasName && problems.length > 0 && (
          <ListProblems
            intro={`${plural(problems.length, 'fila tiene', 'filas tienen')} algo por corregir:`}
            problems={problems}
          />
        )}
        {hasName && problems.length > 0 && ready.length > 0 && (
          <Checkbox checked={skip} onChange={(input) => setSkip(input.target.checked)}>
            Crear los demás y dejar {problems.length === 1 ? 'esa fila' : 'esas filas'} fuera
          </Checkbox>
        )}
        <FormError error={create.error} />
        <Button
          look="primary"
          className="self-start"
          pending={create.pending}
          disabled={!hasName || ready.length === 0 || (problems.length > 0 && !skip)}
          onClick={create.run}
        >
          Crear {amount}
        </Button>
      </Panel>
      {ready.length > 0 && hasName && (
        <Details summary={`Ver cómo ${ready.length === 1 ? 'queda' : 'quedan'}`}>
          <Result challenges={ready} />
        </Details>
      )}
    </div>
  );
}

const Result = ({ challenges }: { challenges: ChallengeInput[] }) => (
  <div className="max-h-120 overflow-y-auto rounded-[18px]">
    <Table
      caption="Retos que se van a crear"
      head={
        <>
          <Th>Reto</Th>
          <Th className="text-right">Puntos</Th>
          <Th>Respuestas</Th>
          <Th className="text-right">Pistas</Th>
        </>
      }
    >
      {challenges.map((challenge, index) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: la lista no cambia de orden
        <tr key={index} className="align-top">
          <th scope="row" className="min-w-40 font-semibold wrap-anywhere">
            {challenge.name}
            <span className="block font-normal text-muted text-note">{challenge.category}</span>
          </th>
          <td className="text-right">{formatNumber(challenge.points)}</td>
          <td className="font-mono text-note wrap-anywhere">
            {challenge.answers.map((answer) => answer.value).join(' | ') || '–'}
          </td>
          <td className="text-right">{challenge.hints.length}</td>
        </tr>
      ))}
    </Table>
  </div>
);

const labels: Record<string, string> = {
  name: 'Nombre',
  category: 'Categoría',
  points: 'Puntos',
  description: 'Enunciado',
  answers: 'Respuesta',
  hints: 'Pistas',
  tags: 'Etiquetas',
  topics: 'Temas',
  credit: 'Autor',
  solution: 'Solución',
};

/** Añade a cada fila lo que la API rechazaría y los nombres que ya están en uso. */
function checked(list: ListedChallenge[], names: string[]): ListedChallenge[] {
  const used = new Map(names.map((name) => [normalizeText(name), 'Ya hay un reto con ese nombre']));
  return list.map((item) => {
    const problems = [...item.problems];
    const fields = new Set<string>();
    for (const [name, message] of Object.entries(formErrors(challengeInputSchema, item.challenge))) {
      const field = name.split('.')[0]!;
      const isKnown = field === 'points' && item.problems.some((text) => text.includes('puntos'));
      if (fields.has(field) || !labels[field] || isKnown) continue;
      fields.add(field);
      problems.push(`${labels[field]}: ${lowerFirst(message)}`);
    }
    const key = normalizeText(item.challenge.name);
    const repeated = key && used.get(key);
    if (repeated) problems.push(repeated);
    else if (key) used.set(key, `El nombre ya está en la fila ${item.row}`);
    return { ...item, problems };
  });
}

/** Tandas que caben en una petición: la API no acepta cuerpos enormes. */
function batches(challenges: ChallengeInput[]): ChallengeInput[][] {
  const result: ChallengeInput[][] = [];
  let size = Number.POSITIVE_INFINITY;
  for (const challenge of challenges) {
    const bytes = new Blob([JSON.stringify(challenge)]).size;
    if (size + bytes > 180_000 || result.at(-1)!.length >= 50) {
      result.push([]);
      size = 0;
    }
    result.at(-1)!.push(challenge);
    size += bytes;
  }
  return result;
}
