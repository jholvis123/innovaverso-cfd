'use client';

import {
  type AdminChallengeRow,
  CHALLENGE_STATES,
  type ChallengeState,
  challengeKindLabels,
  challengeStateLabels,
  difficultyLabels,
  formatNumber,
  normalizeText,
  plural,
} from '@innovaverso/contracts';
import Link from 'next/link';
import { useState } from 'react';
import { useLiveData } from '@/components/live/live-provider';
import { useOrg, useOrgPath } from '@/components/org-context';
import { Button, ButtonLink } from '@/components/ui/button';
import { ConfirmButton } from '@/components/ui/dialog';
import { Field, Input, Select } from '@/components/ui/field';
import { Empty, Notice } from '@/components/ui/notice';
import { Table, Th } from '@/components/ui/table';
import { useToast } from '@/components/ui/toast';
import { api } from '@/lib/api';
import { cn } from '@/lib/cn';
import { useSubmit } from '@/lib/use-submit';
import { AdminHeading } from './admin-heading';

const orders = {
  category: { label: 'Por categoría', compare: () => 0 },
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

export function ChallengeTable({ initial, teams }: { initial: AdminChallengeRow[]; teams: number }) {
  const { event } = useOrg();
  const path = useOrgPath();
  const [challenges, reload] = useLiveData(`${path}/admin/challenges`, initial, ['challenges', 'scoreboard']);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [state, setState] = useState<ChallengeState | ''>('');
  const [order, setOrder] = useState<Order>('category');
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());

  const text = normalizeText(search.trim());
  const visible = challenges
    .filter(
      (challenge) =>
        (!category || challenge.category === category) &&
        (!state || challenge.state === state) &&
        (!text || normalizeText(`${challenge.name} ${challenge.category}`).includes(text)),
    )
    .sort(orders[order].compare);
  const picked = visible.filter((challenge) => selected.has(challenge.id));
  const published = challenges.filter((challenge) => challenge.state === 'visible').length;
  const clear = () => {
    setSearch('');
    setCategory('');
    setState('');
    setOrder('category');
    setSelected(new Set());
  };
  const toggle = (id: string, on: boolean) => {
    const next = new Set(selected);
    if (on) next.add(id);
    else next.delete(id);
    setSelected(next);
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
                placeholder="Nombre o categoría"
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
            {(search || category || state || order !== 'category') && visible.length > 0 && (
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
              onClear={() => setSelected(new Set())}
              onChanged={() => {
                setSelected(new Set());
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
                    <input
                      type="checkbox"
                      aria-label="Seleccionar todos"
                      className="block size-5"
                      checked={picked.length === visible.length}
                      ref={(input) => {
                        if (input) input.indeterminate = picked.length > 0 && picked.length < visible.length;
                      }}
                      onChange={(event) =>
                        setSelected(new Set(event.target.checked ? visible.map(({ id }) => id) : []))
                      }
                    />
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
                    <input
                      type="checkbox"
                      aria-label={`Seleccionar ${challenge.name}`}
                      className="block size-5"
                      checked={selected.has(challenge.id)}
                      onChange={(event) => toggle(challenge.id, event.target.checked)}
                    />
                  </td>
                  <th scope="row" className="min-w-36 font-normal">
                    <Link
                      href={`/admin/retos/${challenge.id}`}
                      className="inline-block pt-1 font-bold underline decoration-field underline-offset-[5px] wrap-anywhere hover:decoration-accent"
                    >
                      {challenge.name}
                    </Link>
                    <span className="block pb-1 text-muted text-note">
                      {challenge.category}
                      {challenge.kind !== 'question' &&
                        `, ${challengeKindLabels[challenge.kind].toLowerCase()}`}
                      <span className="block sm:hidden">
                        {plural(challenge.points, 'punto', 'puntos')},{' '}
                        {plural(challenge.solves, 'acierto', 'aciertos')}
                      </span>
                    </span>
                  </th>
                  <td className="max-sm:hidden">{difficultyLabels[challenge.difficulty]}</td>
                  <td className="text-right font-bold max-sm:hidden">{formatNumber(challenge.points)}</td>
                  <td className="max-sm:hidden">
                    <SolvedBar solves={challenge.solves} total={teams} individual={event.mode !== 'teams'} />
                  </td>
                  <td className="text-right max-sm:hidden">{formatNumber(challenge.attempts)}</td>
                  <td>
                    <StateMark state={challenge.state} />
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

function Filter(props: {
  label: string;
  value: string;
  options: [value: string, label: string][];
  onChange: (value: string) => void;
}) {
  const { label, value, options, onChange } = props;
  return (
    <Field label={label} small>
      <Select className="h-11.5" value={value} onChange={(event) => onChange(event.target.value)}>
        {options.map(([option, text]) => (
          <option key={option} value={option}>
            {text}
          </option>
        ))}
      </Select>
    </Field>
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

export const StateMark = ({ state }: { state: ChallengeState }) => (
  <span className="inline-flex items-center gap-2.25">
    <span
      aria-hidden
      className={cn(
        'size-2.5 rounded-full border-[1.5px]',
        state === 'visible' ? 'border-good bg-good' : 'border-muted',
        state === 'draft' && 'border-dashed',
      )}
    />
    {challengeStateLabels[state]}
  </span>
);

/** Cambia varios retos a la vez. */
function Selection(props: { picked: AdminChallengeRow[]; onClear: () => void; onChanged: () => void }) {
  const { picked, onClear, onChanged } = props;
  const path = useOrgPath();
  const toast = useToast();
  const setState = async (state: ChallengeState) => {
    await api.post(`${path}/admin/challenges/state`, { ids: picked.map(({ id }) => id), state });
    toast(
      `${plural(picked.length, 'reto', 'retos')} ${state === 'visible' ? 'a la vista' : 'fuera de la vista'}`,
    );
    onChanged();
  };
  const show = useSubmit(() => setState('visible'));
  const solved = picked.filter((challenge) => challenge.state === 'visible' && challenge.solves > 0).length;
  return (
    <div className="mb-4">
      <div className="flex flex-wrap items-center gap-2.5 rounded-[14px] border border-accent bg-soft py-2.5 pr-3 pl-5">
        <strong role="status" className="mr-auto font-bold">
          {plural(picked.length, 'reto elegido', 'retos elegidos')}
        </strong>
        <Button size="sm" pending={show.pending} onClick={show.run}>
          Publicar
        </Button>
        <ConfirmButton
          danger={false}
          title={`¿Ocultar ${plural(picked.length, 'reto', 'retos')}?`}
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
        <Button size="sm" look="link" className="px-2" onClick={onClear}>
          Quitar selección
        </Button>
      </div>
      {show.error && (
        <Notice tone="bad" className="mt-2.5">
          {show.error.message}
        </Notice>
      )}
    </div>
  );
}
