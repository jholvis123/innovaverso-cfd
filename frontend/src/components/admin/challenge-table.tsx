'use client';

import {
  type AdminChallengeRow,
  CHALLENGE_STATES,
  type ChallengeModule,
  type ChallengeState,
  challengeKindLabels,
  challengeStateLabels,
  difficultyLabels,
  formatNumber,
  normalizeText,
  plural,
} from '@innovaverso/contracts';
import { MessageSquareText } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { useLiveData } from '@/components/live/live-provider';
import { useOrg, useOrgPath } from '@/components/org-context';
import { Button, ButtonLink } from '@/components/ui/button';
import { ConfirmButton } from '@/components/ui/dialog';
import { Field, Input } from '@/components/ui/field';
import { Empty } from '@/components/ui/notice';
import { Table, Th } from '@/components/ui/table';
import { useToast } from '@/components/ui/toast';
import { api } from '@/lib/api';
import { cn } from '@/lib/cn';
import { formatShort } from '@/lib/time';
import { useNow } from '@/lib/use-now';
import { useSubmit } from '@/lib/use-submit';
import { AdminHeading } from './admin-heading';
import { ChangeChallenges } from './change-challenges';
import { Filter } from './filter';
import { RowCheckbox, SelectionBar, useSelection } from './selection';

const orders = {
  original: { label: 'Original', compare: () => 0 },
  name: {
    label: 'Nombre A–Z',
    compare: (a: AdminChallengeRow, b: AdminChallengeRow) =>
      a.name.localeCompare(b.name, 'es', { numeric: true }),
  },
  solves: {
    label: 'Menos resueltos',
    compare: (a: AdminChallengeRow, b: AdminChallengeRow) => a.solves - b.solves,
  },
  attempts: {
    label: 'Más intentos',
    compare: (a: AdminChallengeRow, b: AdminChallengeRow) => b.attempts - a.attempts,
  },
};
type Order = keyof typeof orders;

/** Con `none`, los que no tienen módulo. */
const none = 'sin-modulo';

export function ChallengeTable({
  initial,
  modules,
}: {
  initial: AdminChallengeRow[];
  modules: ChallengeModule[];
}) {
  const { event, now: loadedAt } = useOrg();
  const path = useOrgPath();
  const now = useNow(loadedAt, 15_000);
  const [challenges, reload] = useLiveData(`${path}/admin/challenges`, initial, ['challenges', 'scoreboard']);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [moduleId, setModuleId] = useState('');
  const [state, setState] = useState<ChallengeState | ''>('');
  const [order, setOrder] = useState<Order>('original');

  const text = normalizeText(search.trim());
  const visible = challenges
    .filter(
      (challenge) =>
        (!category || challenge.category === category) &&
        (!moduleId || (challenge.moduleId ?? none) === moduleId) &&
        (!state || challenge.state === state) &&
        (!text || searchText(challenge).includes(text)),
    )
    .sort(orders[order].compare);
  const selection = useSelection(visible.map(({ id }) => id));
  const picked = visible.filter((challenge) => selection.has(challenge.id));
  const published = challenges.filter((challenge) => challenge.state === 'visible').length;
  const clear = () => {
    setSearch('');
    setCategory('');
    setModuleId('');
    setState('');
    setOrder('original');
    selection.clear();
  };

  return (
    <>
      <AdminHeading
        title="Retos"
        intro={
          challenges.length > 0
            ? `${plural(challenges.length, 'reto', 'retos')}, ${plural(published, 'publicado', 'publicados')}`
            : 'Los retos que verán los participantes durante el evento.'
        }
      >
        <ButtonLink href="/admin/retos/modulos">Módulos</ButtonLink>
        {challenges.length > 1 && <ButtonLink href="/admin/retos/orden">Orden</ButtonLink>}
        <ButtonLink href="/admin/retos/lista">Desde una lista</ButtonLink>
        <ButtonLink href="/admin/retos/nuevo" look="primary">
          Nuevo reto
        </ButtonLink>
      </AdminHeading>
      {challenges.length === 0 ? (
        <Empty
          action={
            <ButtonLink href="/admin/retos/nuevo" look="primary">
              Crear el primero
            </ButtonLink>
          }
        >
          Este evento todavía no tiene retos.
        </Empty>
      ) : (
        <>
          {/* biome-ignore lint/a11y/useSemanticElements: son filtros de la lista, no un formulario que se envía */}
          <div role="search" className="mb-4 flex flex-wrap items-end gap-x-4 gap-y-3">
            <Field label="Buscar reto" small className="max-w-85 flex-1 basis-55">
              <Input
                type="search"
                placeholder="Nombre, etiqueta o tema"
                className="h-11.5"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </Field>
            <Filter
              label="Categoría"
              value={category}
              onChange={setCategory}
              options={[
                ['', 'Todas'],
                ...[...new Set(challenges.map((challenge) => challenge.category))].map(
                  (name): [string, string] => [name, name],
                ),
              ]}
            />
            {modules.length > 0 && (
              <Filter
                label="Módulo"
                value={moduleId}
                onChange={setModuleId}
                options={[
                  ['', 'Todos'],
                  ...modules.map(({ id, name }): [string, string] => [id, name]),
                  [none, 'Sin módulo'],
                ]}
              />
            )}
            <Filter
              label="Estado"
              value={state}
              onChange={(value) => setState(value as ChallengeState | '')}
              options={[
                ['', 'Todos'],
                ...CHALLENGE_STATES.map((value): [string, string] => [value, challengeStateLabels[value]]),
              ]}
            />
            <Filter
              label="Ordenar"
              value={order}
              onChange={(value) => setOrder(value as Order)}
              options={Object.entries(orders).map(([value, { label }]) => [value, label])}
            />
            {(search || category || moduleId || state || order !== 'original') && visible.length > 0 && (
              <Button look="link" onClick={clear}>
                Quitar filtros
              </Button>
            )}
            <span role="status" className="ml-auto flex min-h-11 items-center text-muted">
              {visible.length} de {challenges.length}
            </span>
          </div>
          {picked.length > 0 && (
            <Selection
              picked={picked}
              modules={modules}
              categories={[...new Set(challenges.map((challenge) => challenge.category))]}
              onClear={selection.clear}
              onChanged={() => {
                selection.clear();
                reload();
              }}
            />
          )}
          {visible.length === 0 ? (
            <Empty
              action={
                <Button look="primary" onClick={clear}>
                  Quitar filtros
                </Button>
              }
            >
              Ningún reto coincide con esos filtros.
            </Empty>
          ) : (
            <Table
              caption="Retos del evento"
              className="sm:min-w-[860px]"
              head={
                <>
                  <Th className="w-12 pr-0!">
                    <RowCheckbox label="Seleccionar todos" {...selection.all} />
                  </Th>
                  <Th>Reto</Th>
                  <Th className="max-sm:hidden">Dificultad</Th>
                  <Th className="text-right max-sm:hidden">Puntos</Th>
                  <Th className="max-sm:hidden">Lo resolvieron</Th>
                  <Th className="text-right max-sm:hidden">Intentos</Th>
                  <Th>Estado</Th>
                </>
              }
            >
              {visible.map((challenge) => (
                <tr key={challenge.id}>
                  <td className="pr-0!">
                    <RowCheckbox
                      label={`Seleccionar ${challenge.name}`}
                      checked={selection.has(challenge.id)}
                      onChange={(on) => selection.toggle(challenge.id, on)}
                    />
                  </td>
                  <th scope="row" className="min-w-36 font-normal">
                    <span className="flex flex-wrap items-baseline gap-x-2.5">
                      <Link
                        href={`/admin/retos/${challenge.id}`}
                        className="inline-block pt-1 font-bold underline decoration-field underline-offset-[5px] wrap-anywhere hover:decoration-accent"
                      >
                        {challenge.name}
                      </Link>
                      {challenge.notes > 0 && (
                        <span
                          title="Notas internas"
                          className="inline-flex items-center gap-1 text-muted text-note"
                        >
                          <MessageSquareText aria-hidden className="size-4" />
                          {challenge.notes}
                          <span className="sr-only">{challenge.notes === 1 ? 'nota' : 'notas'}</span>
                        </span>
                      )}
                    </span>
                    <span className="block text-balance pb-1 text-muted text-note">
                      {[
                        challenge.category,
                        challenge.kind !== 'question' && challengeKindLabels[challenge.kind].toLowerCase(),
                        modules.find(({ id }) => id === challenge.moduleId)?.name,
                      ]
                        .filter(Boolean)
                        .join(', ')}
                      <span className="block sm:hidden">
                        {plural(challenge.points, 'punto', 'puntos')},{' '}
                        {plural(challenge.solves, 'acierto', 'aciertos')}
                      </span>
                    </span>
                  </th>
                  <td className="max-sm:hidden">{difficultyLabels[challenge.difficulty]}</td>
                  <td className="text-right font-bold max-sm:hidden">{formatNumber(challenge.points)}</td>
                  <td className="max-sm:hidden">
                    <SolvedBar
                      solves={challenge.solves}
                      total={challenge.audience}
                      individual={event.mode !== 'teams'}
                    />
                  </td>
                  <td className="text-right max-sm:hidden">{formatNumber(challenge.attempts)}</td>
                  <td>
                    <StateMark challenge={challenge} now={now} />
                  </td>
                </tr>
              ))}
            </Table>
          )}
        </>
      )}
    </>
  );
}

/** Qué parte de los equipos lo resolvió. */
export function SolvedBar(props: { solves: number; total: number; individual?: boolean }) {
  const { solves, total, individual } = props;
  const share = total === 0 ? 0 : Math.min(100, (100 * solves) / total);
  return (
    <span className="flex items-center gap-3" title={individual ? 'Personas inscritas' : 'Equipos'}>
      <span aria-hidden className="h-2 w-27 flex-none overflow-hidden rounded-full bg-soft max-sm:hidden">
        <span className="block h-full rounded-full bg-accent" style={{ width: `${share}%` }} />
      </span>
      <span className="whitespace-nowrap">
        {formatNumber(solves)} de {formatNumber(total)}
      </span>
    </span>
  );
}

/** Estado del reto. Uno publicado que todavía no llega a su hora está programado. */
function StateMark({ challenge, now }: { challenge: AdminChallengeRow; now: number }) {
  const { timeZone } = useOrg();
  const { state, publishAt } = challenge;
  const isScheduled = state === 'visible' && publishAt !== null && Date.parse(publishAt) > now;
  return (
    <span className="inline-flex items-baseline gap-2.25">
      <span
        aria-hidden
        className={cn(
          'size-2.5 flex-none rounded-full border-[1.5px]',
          state === 'visible' && !isScheduled ? 'border-good bg-good' : 'border-muted',
          isScheduled && 'border-good',
          state === 'draft' && 'border-dashed',
        )}
      />
      <span>
        {isScheduled ? 'Programado' : challengeStateLabels[state]}
        {isScheduled && (
          <span className="block whitespace-nowrap text-muted text-note">
            {formatShort(publishAt, timeZone)}
          </span>
        )}
      </span>
    </span>
  );
}

const searchText = ({ name, category, tags, topics }: AdminChallengeRow) =>
  normalizeText([name, category, ...tags, ...topics].join(' '));

/** Cambia varios retos a la vez. */
function Selection(props: {
  picked: AdminChallengeRow[];
  modules: ChallengeModule[];
  categories: string[];
  onClear: () => void;
  onChanged: () => void;
}) {
  const { picked, modules, categories, onClear, onChanged } = props;
  const path = useOrgPath();
  const toast = useToast();
  const ids = picked.map(({ id }) => id);
  const setState = async (state: ChallengeState) => {
    await api.patch(`${path}/admin/challenges`, { ids, state });
    toast(
      `${plural(picked.length, 'reto', 'retos')} ${state === 'visible' ? 'a la vista' : 'fuera de la vista'}`,
    );
    onChanged();
  };
  const show = useSubmit(() => setState('visible'));
  const solved = picked.filter((challenge) => challenge.state === 'visible' && challenge.solves > 0).length;
  const solves = picked.reduce((sum, challenge) => sum + challenge.solves, 0);
  const amount = plural(picked.length, 'reto', 'retos');
  return (
    <SelectionBar
      label={plural(picked.length, 'reto elegido', 'retos elegidos')}
      error={show.error?.message}
      onClear={onClear}
    >
      <Button size="sm" pending={show.pending} onClick={show.run}>
        Publicar
      </Button>
      <ConfirmButton
        danger={false}
        title={`¿Ocultar ${amount}?`}
        description={
          solved > 0
            ? 'Los participantes dejarán de verlos. Mientras estén ocultos, los puntos de quienes ya los resolvieron no cuentan; vuelven al publicarlos otra vez.'
            : 'Los participantes dejarán de verlos hasta que los publiques otra vez.'
        }
        confirm="Ocultar"
        onConfirm={() => setState('hidden')}
      >
        Ocultar
      </ConfirmButton>
      <ChangeChallenges
        ids={ids}
        modules={modules}
        categories={categories}
        onChanged={() => {
          toast(`${amount} con los cambios aplicados`);
          onChanged();
        }}
      />
      <ConfirmButton
        look="danger"
        title={`¿Borrar ${amount}?`}
        description={
          solves > 0
            ? `Se borran con sus pistas, sus archivos y ${plural(solves, 'acierto', 'aciertos')}: quienes los resolvieron pierden esos puntos. No se puede deshacer.`
            : 'Se borran con sus pistas y sus archivos. No se puede deshacer.'
        }
        confirm="Borrar"
        onConfirm={async () => {
          await api.post(`${path}/admin/challenges/delete`, { ids });
          toast(`${amount} ${picked.length === 1 ? 'borrado' : 'borrados'}`);
          onChanged();
        }}
      >
        Borrar
      </ConfirmButton>
    </SelectionBar>
  );
}
