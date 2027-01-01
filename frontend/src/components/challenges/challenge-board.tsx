'use client';

import {
  type BoardView,
  type ChallengeCard,
  DIFFICULTIES,
  type Difficulty,
  difficultyLabels,
  formatNumber,
  isStaff,
  normalizeText,
  plural,
} from '@innovaverso/contracts';
import { CalendarClock } from 'lucide-react';
import dynamic from 'next/dynamic';
import { useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Constellation } from '@/components/brand/constellation';
import { Sky } from '@/components/brand/sky';
import { useLiveData } from '@/components/live/live-provider';
import { useOrg } from '@/components/org-context';
import { useCountdown } from '@/components/site/countdown';
import { Button, ButtonLink } from '@/components/ui/button';
import { Checkbox, Field, Input, Segments, Select } from '@/components/ui/field';
import { Empty, Notice } from '@/components/ui/notice';
import { Figures } from '@/components/ui/panel';
import { cn } from '@/lib/cn';
import { formatMoment } from '@/lib/time';
import { useNow } from '@/lib/use-now';
import { ChallengeProgress } from './challenge-progress';
import { ChallengeTile } from './challenge-tile';

const ChallengeDialog = dynamic(() => import('./challenge-dialog').then((module) => module.ChallengeDialog), {
  loading: () => (
    <div
      role="status"
      className="fixed bottom-5 left-1/2 z-30 -translate-x-1/2 rounded-xl border border-line bg-panel p-4"
    >
      Abriendo reto…
    </div>
  ),
});

const all = '';
/** Los retos que no están en ningún módulo. */
const loose = 'otros';

export function ChallengeBoard({ initial }: { initial: BoardView }) {
  const { slug, event, viewer } = useOrg();
  const [board, reload] = useLiveData(`/o/${slug}/challenges`, initial, ['challenges', 'scoreboard']);
  const { team, ordered, nextAt } = board;
  const modules = useMemo(() => modulesOf(board), [board]);
  const [chosenModule, setModule] = useState(all);
  // Si ese módulo ya no está, se vuelven a ver todos.
  const module = modules.find(({ id }) => id === chosenModule);
  const challenges = module?.challenges ?? board.challenges;
  const [chosenCategory, setCategory] = useState(all);
  const category = challenges.some((challenge) => challenge.category === chosenCategory)
    ? chosenCategory
    : all;
  const [search, setSearch] = useState('');
  const [tag, setTag] = useState(all);
  const [difficulty, setDifficulty] = useState<Difficulty | ''>('');
  const [hideSolved, setHideSolved] = useState(false);
  const [order, setOrder] = useState('');
  const [freshId, setFreshId] = useState<string>();

  const categories = useMemo(() => groupByCategory(challenges, ordered), [challenges, ordered]);
  const totals = useMemo(() => new Map(categories), [categories]);
  const tags = useMemo(
    () =>
      [...new Set(board.challenges.flatMap((item) => item.tags))].sort((a, b) => a.localeCompare(b, 'es')),
    [board.challenges],
  );
  const visible = useMemo(() => {
    const text = normalizeText(search.trim());
    const filtered = challenges.filter(
      (challenge) =>
        (!category || challenge.category === category) &&
        (!tag || challenge.tags.includes(tag)) &&
        (!difficulty || challenge.difficulty === difficulty) &&
        (!hideSolved || !challenge.solved) &&
        (!text || searchText(challenge).includes(text)),
    );
    if (order === 'points') filtered.sort((a, b) => b.points - a.points);
    if (order === 'popular') filtered.sort((a, b) => b.solveCount - a.solveCount);
    // Las categorías conservan su sitio, cualquiera que sea el orden de sus retos.
    const place = new Map(categories.map(([name], index) => [name, index]));
    return groupByCategory(filtered, true).sort(([a], [b]) => place.get(a)! - place.get(b)!);
  }, [challenges, categories, category, tag, difficulty, hideSolved, search, order]);
  const count = visible.reduce((sum, [, list]) => sum + list.length, 0);
  const hasFilters = Boolean(search || category || tag || difficulty || hideSolved || order);

  const dialog = useOpenChallenge();
  const opened = board.challenges.find((challenge) => challenge.id === dialog.id);
  const clear = () => {
    setSearch('');
    setCategory(all);
    setTag(all);
    setDifficulty('');
    setHideSolved(false);
    setOrder('');
  };

  return (
    <>
      <section aria-label="Tu avance" className="relative overflow-hidden">
        <Sky />
        <div className="wrap relative pt-7 pb-5.5 sm:pt-8.5">
          <div className="flex flex-wrap items-end justify-between gap-x-10 gap-y-5">
            <div className="min-w-0">
              <p className="font-semibold text-accent">{event.name}</p>
              <h1 className="display text-[38px] leading-[1.08] sm:text-[55px]">Retos</h1>
            </div>
            <Progress team={team} challenges={board.challenges} />
          </div>
          {modules.length > 0 && (
            <div className="mt-6">
              <Segments
                label="Módulos"
                className="w-max"
                value={module?.id ?? all}
                onChange={setModule}
                options={[
                  { value: all, label: 'Todos' },
                  ...modules.map(({ id, name }) => ({ value: id, label: name })),
                ]}
              />
              {module?.description && <p className="mt-3 max-w-[70ch]">{module.description}</p>}
            </div>
          )}
          {team && challenges.length > 0 && <ChallengeProgress challenges={challenges} />}
          {/* Con una sola categoría no hay nada que elegir. */}
          {categories.length > 1 && (
            // biome-ignore lint/a11y/useSemanticElements: un fieldset añadiría una leyenda que ya da el contexto
            <div
              role="group"
              aria-label="Categorías"
              className="scroll-row mt-7 flex gap-2.5 max-sm:-mx-4 max-sm:px-4 max-sm:py-0.5"
            >
              <CategoryCard
                name="Todas"
                challenges={challenges}
                all
                active={!category}
                freshId={freshId}
                onPick={() => setCategory(all)}
              />
              {categories.map(([name, list]) => (
                <CategoryCard
                  key={name}
                  name={name}
                  challenges={list}
                  active={category === name}
                  freshId={freshId}
                  onPick={() => setCategory(category === name ? all : name)}
                />
              ))}
            </div>
          )}
        </div>
      </section>

      <div className="wrap pb-11">
        <Participation />
        {nextAt && event.phase !== 'ended' && <NextOpening at={nextAt} onOpen={reload} />}
        {challenges.length > 0 && (
          // biome-ignore lint/a11y/useSemanticElements: son filtros de la lista, no un formulario que se envía
          <div
            role="search"
            className="flex flex-wrap items-end gap-x-4 gap-y-3 rounded-[18px] border border-line bg-panel p-4"
          >
            <Field label="Buscar reto" small className="max-w-95 flex-1 basis-52">
              <Input
                type="search"
                placeholder={tags.length > 0 ? 'Nombre, categoría o etiqueta' : 'Nombre o categoría'}
                className="h-11.5"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </Field>
            {tags.length > 0 && (
              <Field label="Etiqueta" small className="max-w-60">
                <Select className="h-11.5" value={tag} onChange={(event) => setTag(event.target.value)}>
                  <option value={all}>Todas</option>
                  {tags.map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </Select>
              </Field>
            )}
            <Field label="Dificultad" small>
              <Select
                className="h-11.5"
                value={difficulty}
                onChange={(event) => setDifficulty(event.target.value as Difficulty | '')}
              >
                <option value="">Todas</option>
                {DIFFICULTIES.map((value) => (
                  <option key={value} value={value}>
                    {difficultyLabels[value]}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Orden por categoría" small>
              <Select className="h-11.5" value={order} onChange={(e) => setOrder(e.target.value)}>
                <option value="">Original</option>
                <option value="points">Más puntos</option>
                <option value="popular">Más resueltos</option>
              </Select>
            </Field>
            <Checkbox
              className="font-semibold"
              checked={hideSolved}
              onChange={(event) => setHideSolved(event.target.checked)}
            >
              Ocultar resueltos
            </Checkbox>
            {hasFilters && count > 0 && (
              <Button look="link" onClick={clear}>
                Quitar filtros
              </Button>
            )}
            <span role="status" className="ml-auto flex min-h-11.5 items-center text-muted">
              {plural(count, 'reto', 'retos')}
            </span>
          </div>
        )}

        {challenges.length === 0 && (
          <Empty
            className="mt-7"
            action={
              isStaff(viewer?.role) && (
                <ButtonLink href="/admin/retos" look="primary">
                  Preparar los retos
                </ButtonLink>
              )
            }
          >
            Todavía no hay retos publicados. Cuando aparezca el primero, lo verás aquí sin recargar la página.
          </Empty>
        )}
        {challenges.length > 0 && visible.length === 0 && (
          <Empty
            className="mt-7"
            action={
              <Button look="primary" onClick={clear}>
                Quitar filtros
              </Button>
            }
          >
            Ningún reto coincide con esos filtros.
          </Empty>
        )}
        {visible.map(([name, list]) => {
          const total = totals.get(name)!;
          return (
            <section key={name} aria-label={name} className="challenge-group mt-7">
              <div className="mb-3 flex items-baseline gap-3">
                <h2 className="display text-2xl leading-[1.2]">{name}</h2>
                <span className="text-muted">{solvedText(total)} resueltos</span>
              </div>
              <div className="grid grid-cols-[repeat(auto-fill,minmax(min(264px,100%),1fr))] gap-4">
                {list.map((challenge) => (
                  <ChallengeTile
                    key={challenge.id}
                    challenge={challenge}
                    unit={event.mode}
                    onOpen={() => dialog.open(challenge.id)}
                  />
                ))}
              </div>
            </section>
          );
        })}
      </div>

      {opened && (
        <ChallengeDialog
          // Al pasar de un reto a otro, la ventana empieza limpia.
          key={dialog.id ?? 'cerrada'}
          challenge={opened}
          siblings={board.challenges.filter((item) => item.category === opened.category)}
          onClose={dialog.close}
          onGo={dialog.replace}
          onSolved={(id) => {
            setFreshId(id);
            reload();
          }}
        />
      )}
    </>
  );
}

/** El reto abierto queda en la dirección: se puede compartir, y «Atrás» lo cierra. */
function useOpenChallenge() {
  const id = useSearchParams().get('reto');
  const pushed = useRef(false);
  return {
    id,
    open: (next: string) => {
      pushed.current = true;
      window.history.pushState(null, '', `?reto=${next}`);
    },
    replace: (next: string) => window.history.replaceState(null, '', `?reto=${next}`),
    close: () => {
      if (pushed.current) window.history.back();
      else window.history.replaceState(null, '', window.location.pathname);
      pushed.current = false;
    },
  };
}

/** Los módulos con sus retos. Si hay retos sueltos, van juntos al final. */
function modulesOf({ modules, challenges }: BoardView) {
  if (modules.length === 0) return [];
  const list = modules.map((module) => ({
    ...module,
    challenges: challenges.filter(({ moduleId }) => moduleId === module.id),
  }));
  const others = challenges.filter(({ moduleId }) => !modules.some(({ id }) => id === moduleId));
  if (others.length > 0) list.push({ id: loose, name: 'Otros', description: '', challenges: others });
  return list;
}

const searchText = ({ name, category, tags }: ChallengeCard) =>
  normalizeText([name, category, ...tags].join(' '));

/** Con `inOrder`, las categorías van como aparecen en la lista; si no, primero las que tienen más retos. */
function groupByCategory(challenges: ChallengeCard[], inOrder: boolean): [string, ChallengeCard[]][] {
  const groups = new Map<string, ChallengeCard[]>();
  for (const challenge of challenges) {
    const list = groups.get(challenge.category);
    if (list) list.push(challenge);
    else groups.set(challenge.category, [challenge]);
  }
  if (inOrder) return [...groups];
  return [...groups].sort(
    ([a, first], [b, second]) => second.length - first.length || a.localeCompare(b, 'es'),
  );
}

const solvedText = (challenges: ChallengeCard[]) =>
  `${challenges.filter((challenge) => challenge.solved).length} de ${challenges.length}`;

function CategoryCard(props: {
  name: string;
  challenges: ChallengeCard[];
  all?: boolean;
  active: boolean;
  freshId: string | undefined;
  onPick: () => void;
}) {
  const { name, challenges, all: isAll, active, freshId, onPick } = props;
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onPick}
      style={{ flexGrow: isAll ? 2 : Math.min(6, Math.max(2, challenges.length)) }}
      className={cn(
        'shrink-0 basis-39.5 rounded-[18px] border border-line bg-panel px-4 pt-4 pb-3 text-left leading-snug max-sm:grow-0! sm:max-w-96 sm:shrink',
        'hover:border-accent aria-pressed:border-accent aria-pressed:bg-soft',
      )}
    >
      <Constellation
        name={name}
        all={isAll ?? false}
        stars={challenges.map(({ id, solved }) => ({ id, lit: solved }))}
        freshId={challenges.some(({ id }) => id === freshId) ? freshId : undefined}
        className="mx-1.5 mt-1 mb-3.5 h-13.5"
      />
      <span className="block truncate font-bold">{name}</span>
      <span className="block text-muted text-note">
        {solvedText(challenges)}
        {isAll && ' resueltos'}
      </span>
    </button>
  );
}

function Progress({ team, challenges }: Pick<BoardView, 'team' | 'challenges'>) {
  const countdown = useCountdown();
  const total = challenges.reduce((sum, challenge) => sum + challenge.points, 0);
  return (
    <Figures
      className="max-sm:w-full"
      items={
        team
          ? [
              countdown,
              {
                label: 'Tu puesto',
                value: team.position
                  ? `${team.position}.º de ${formatNumber(team.totalTeams)}`
                  : 'Sin puntos',
              },
              { label: 'Puntos', value: formatNumber(team.points) },
            ]
          : [
              countdown,
              { label: 'Retos', value: formatNumber(challenges.length) },
              { label: 'Puntos en juego', value: formatNumber(total) },
            ]
      }
    />
  );
}

/** Cuándo aparece el próximo reto programado. Al llegar la hora, la página lo pide sola. */
function NextOpening({ at, onOpen }: { at: string; onOpen: () => void }) {
  const { now: loadedAt, timeZone } = useOrg();
  const isTime = useNow(loadedAt) >= Date.parse(at);
  // biome-ignore lint/correctness/useExhaustiveDependencies: avisa una sola vez por cada hora programada
  useEffect(() => {
    if (!isTime) return;
    // En un momento al azar: si no, todos los navegadores preguntarían en el mismo segundo.
    const timer = setTimeout(onOpen, 1000 + Math.random() * 5000);
    return () => clearTimeout(timer);
  }, [isTime, at]);
  return (
    <p className="my-3 flex items-start gap-2.5">
      <CalendarClock aria-hidden className="mt-0.5 size-5 flex-none text-accent" />
      <span>
        {isTime ? (
          'Se está abriendo un reto nuevo…'
        ) : (
          <>
            El próximo reto aparece el <strong className="font-bold">{formatMoment(at, timeZone)}</strong>.
          </>
        )}
      </span>
    </p>
  );
}

/** Dice qué falta para poder responder, si falta algo. */
function Participation() {
  const { event, viewer } = useOrg();
  if (event.phase === 'ended') return null;
  if (isStaff(viewer?.role))
    return (
      <Notice className="my-3">
        Organizas este evento: puedes probar los retos, pero tus respuestas no suman puntos.
      </Notice>
    );
  if (!viewer?.enrolled)
    return (
      <Notice
        className="my-3"
        action={
          <ButtonLink href="/registro" look="primary">
            Inscribirme
          </ButtonLink>
        }
      >
        Para responder, primero inscríbete en el evento.
      </Notice>
    );
  if (!viewer.team)
    return (
      <Notice
        className="my-3"
        action={
          <ButtonLink href="/equipo" look="primary">
            Crear o unirme a un equipo
          </ButtonLink>
        }
      >
        Para responder necesitas un equipo.
      </Notice>
    );
  if (event.phase === 'paused')
    return (
      <Notice className="my-3">
        La organización puso los envíos en pausa. Puedes seguir leyendo los retos.
      </Notice>
    );
  return null;
}
