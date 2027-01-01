'use client';

import {
  type ChallengeCard,
  type ChallengeSolve,
  difficultyLabels,
  formatNumber,
  isStaff,
  type OwnSubmission,
} from '@innovaverso/contracts';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useOrg, useOrgPath } from '@/components/org-context';
import { Dialog } from '@/components/ui/dialog';
import { Segments } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { api, messageOf } from '@/lib/api';
import { formatAgo } from '@/lib/time';
import { useNow } from '@/lib/use-now';
import { Statement } from './challenge-statement';
import { ResultMark } from './result-mark';

type Tab = 'reto' | 'aciertos' | 'respuestas';

export function ChallengeDialog(props: {
  challenge: ChallengeCard;
  /** Los retos de su categoría, para dibujar la constelación al resolverlo. */
  siblings: ChallengeCard[];
  onClose: () => void;
  onGo: (id: string) => void;
  onSolved: (id: string) => void;
}) {
  const { challenge, siblings, onClose, onGo, onSolved } = props;
  const { event, viewer } = useOrg();
  const [tab, setTab] = useState<Tab>('reto');
  const { id, name, category, difficulty, points, solveCount } = challenge;
  const hasOwn = event.showSubmissions && !!viewer?.team && !isStaff(viewer.role);
  return (
    <Dialog
      open
      wide
      onClose={onClose}
      above={`${category}, dificultad ${difficultyLabels[difficulty].toLowerCase()}`}
      title={name}
      aside={
        <div className="text-right leading-[1.2]">
          <div className="display tnum text-[30px] leading-[1.1] sm:text-4xl">{formatNumber(points)}</div>
          <div className="text-muted">puntos</div>
        </div>
      }
    >
      <Segments<Tab>
        label="Vista"
        value={tab}
        onChange={setTab}
        className="w-max"
        options={[
          { value: 'reto', label: 'Reto' },
          { value: 'aciertos', label: `Quién lo resolvió (${solveCount})` },
          ...(hasOwn ? [{ value: 'respuestas' as const, label: 'Tus respuestas' }] : []),
        ]}
      />
      {tab === 'aciertos' && <Solvers id={id} />}
      {tab === 'respuestas' && <OwnAnswers id={id} />}
      {tab === 'reto' && (
        <Statement challenge={challenge} siblings={siblings} onGo={onGo} onSolved={onSolved} />
      )}
    </Dialog>
  );
}

/** Lo que se pide al abrir una pestaña. */
function useLoaded<T>(path: string): { data: T | null; error: string } {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let isCurrent = true;
    api
      .get<T>(path)
      .then((fresh) => isCurrent && setData(fresh))
      .catch((failure) => isCurrent && setError(messageOf(failure)));
    return () => {
      isCurrent = false;
    };
  }, [path]);
  return { data, error };
}

function Waiting({ error }: { error: string }) {
  if (!error)
    return (
      <p role="status" className="mt-5 text-muted">
        Cargando…
      </p>
    );
  return (
    <Notice tone="bad" className="mt-5">
      {error}
    </Notice>
  );
}

function Solvers({ id }: { id: string }) {
  const { now: loadedAt, event } = useOrg();
  const now = useNow(loadedAt, 30_000);
  const { data: solves, error } = useLoaded<ChallengeSolve[]>(`${useOrgPath()}/challenges/${id}/solves`);
  if (!solves) return <Waiting error={error} />;
  if (solves.length === 0)
    return (
      <p className="mt-5">
        Nadie lo ha resuelto todavía.{' '}
        {event.mode === 'teams' ? 'Pueden ser el primer equipo.' : 'Puedes ser la primera persona.'}
      </p>
    );
  return (
    <ol className="mt-4">
      {solves.map((solve, index) => (
        <li
          key={solve.teamId}
          className="flex items-center gap-4 border-line border-t py-2.5 first:border-t-0"
        >
          <span className="display tnum w-9 flex-none text-muted">{index + 1}.º</span>
          <Link
            href={`/equipos/${solve.teamId}`}
            className="min-w-0 flex-1 font-semibold underline decoration-field underline-offset-4 wrap-anywhere"
          >
            {solve.team}
          </Link>
          <time dateTime={solve.at} className="flex-none text-muted">
            {formatAgo(solve.at, now)}
          </time>
        </li>
      ))}
    </ol>
  );
}

function OwnAnswers({ id }: { id: string }) {
  const { now: loadedAt, event } = useOrg();
  const now = useNow(loadedAt, 30_000);
  const path = `${useOrgPath()}/challenges/${id}/submissions`;
  const { data: answers, error } = useLoaded<OwnSubmission[]>(path);
  const byTeams = event.mode === 'teams';
  if (!answers) return <Waiting error={error} />;
  if (answers.length === 0)
    return (
      <p className="mt-5">
        {byTeams ? 'Tu equipo todavía no respondió este reto.' : 'Todavía no respondiste este reto.'}
      </p>
    );
  return (
    <ul className="mt-4">
      {answers.map((item) => (
        <li
          key={item.id}
          className="flex flex-wrap items-baseline gap-x-4 gap-y-0.5 border-line border-t py-2.5 first:border-t-0"
        >
          <span className="min-w-0 flex-1 basis-60">
            <span className="block font-mono wrap-anywhere">{item.answer}</span>
            <span className="block text-muted text-note wrap-anywhere">
              {byTeams && `${item.by}, `}
              <time dateTime={item.at}>
                {byTeams ? formatAgo(item.at, now).toLowerCase() : formatAgo(item.at, now)}
              </time>
            </span>
          </span>
          <ResultMark result={item.result} />
        </li>
      ))}
    </ul>
  );
}
