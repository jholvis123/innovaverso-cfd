'use client';

import {
  type AnswerParts,
  type AnswerResult,
  type ChallengeCard,
  type ChallengeDetail,
  isStaff,
  plural,
  type SolveRule,
} from '@innovaverso/contracts';
import { type FormEvent, useEffect, useState } from 'react';
import { Constellation } from '@/components/brand/constellation';
import { celebrate } from '@/components/effects/celebrate';
import { useOrg, useOrgPath } from '@/components/org-context';
import { Button, ButtonLink } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { api } from '@/lib/api';
import { cn } from '@/lib/cn';
import { formatDuration } from '@/lib/time';
import { useNow } from '@/lib/use-now';
import { useSubmit } from '@/lib/use-submit';

/** El campo para responder o, si ahora no se puede, el motivo. */
export function Answer(props: {
  challenge: ChallengeDetail;
  siblings: ChallengeCard[];
  onResult: (result: AnswerResult) => void;
  /** Pasó la espera: el equipo vuelve a tener intentos. */
  onExpired: () => void;
}) {
  const { challenge, siblings, onResult, onExpired } = props;
  const { event, viewer } = useOrg();
  const path = useOrgPath();
  const [answer, setAnswer] = useState('');
  const [result, setResult] = useState<AnswerResult | null>(null);
  const staff = isStaff(viewer?.role);
  const byTeams = event.mode === 'teams';
  const send = useSubmit(async () => {
    setResult(null);
    const reply = await api.post<AnswerResult>(`${path}/challenges/${challenge.id}/answer`, { answer });
    setResult(reply);
    if (reply.result === 'correct' || reply.result === 'test_correct') celebrate();
    if (reply.result !== 'incorrect' && reply.result !== 'test_incorrect') setAnswer('');
    onResult(reply);
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    send.run();
  };

  if (result?.result === 'correct')
    return (
      <div
        role="status"
        className="success-banner mt-4.5 flex flex-wrap items-center justify-between gap-x-7 gap-y-3.5 rounded-[14px] bg-good-soft px-5.5 py-4.5"
      >
        <div className="flex-1 basis-65">
          <div className="display text-[21px] text-good">Respuesta correcta</div>
          <div>{result.message}</div>
        </div>
        <Constellation
          name={challenge.category}
          stars={siblings.map(({ id, solved }) => ({ id, lit: solved || id === challenge.id }))}
          freshId={challenge.id}
          className="mx-2 my-1.5 h-13 w-47.5"
        />
      </div>
    );
  if (challenge.solved && !staff)
    return (
      <Notice tone="good" className="mt-4">
        {byTeams ? 'Tu equipo ya resolvió este reto.' : 'Ya resolviste este reto.'}
      </Notice>
    );
  if (event.phase === 'ended' && !staff)
    return <Notice className="mt-4">El evento terminó: ya no se reciben respuestas.</Notice>;
  if (event.phase === 'paused' && !staff)
    return (
      <Notice className="mt-4">
        Los envíos están en pausa. Podrás responder cuando la organización los reanude.
      </Notice>
    );
  if (!staff && !viewer?.team)
    return (
      <Notice
        className="mt-4"
        action={
          <ButtonLink href={viewer?.enrolled ? '/equipo' : '/registro'} look="primary">
            {viewer?.enrolled ? 'Crear o unirme a un equipo' : 'Inscribirme'}
          </ButtonLink>
        }
      >
        {viewer?.enrolled ? 'Para responder necesitas un equipo.' : 'Para responder, primero inscríbete.'}
      </Notice>
    );
  const { parts, solveRule, attemptsLeft, maxAttempts, retryAt } = challenge;
  if (attemptsLeft === 0 && !staff)
    return (
      <div className="mt-4 flex flex-col gap-2.5">
        {(result || !retryAt) && (
          <Notice tone="bad">
            {result?.message ??
              (byTeams
                ? 'Tu equipo ya usó todos los intentos de este reto.'
                : 'Ya usaste todos los intentos de este reto.')}
          </Notice>
        )}
        {retryAt && <RetryWait key={retryAt} until={retryAt} onEnd={onExpired} />}
      </div>
    );
  // Cada integrante responde una vez: a quien ya lo hizo solo le queda esperar al resto.
  const hasDoneMine =
    !staff && solveRule === 'members' && !!parts && !parts.waiting.includes(viewer?.name ?? '');
  const good = ['test_correct', 'already_solved', 'partial'].includes(result?.result ?? '');
  const failure = send.error?.fields.answer ? null : send.error?.message;
  const message = (result || failure) && (
    <Notice tone={good ? 'good' : result?.result === 'repeated' ? 'info' : 'bad'} className="mt-4">
      {failure ?? result?.message}
    </Notice>
  );
  return (
    <form onSubmit={submit} noValidate className="mt-2 border-line border-t pt-5">
      {parts && <Parts rule={solveRule} parts={parts} byTeams={byTeams} />}
      {hasDoneMine ? (
        (message ?? <Notice tone="good">Tu respuesta ya cuenta. Falta el resto de tu equipo.</Notice>)
      ) : (
        <>
          <Field
            label={parts && solveRule === 'all' ? 'Una de las respuestas' : 'Tu respuesta'}
            error={send.error?.fields.answer}
          >
            <div className="flex flex-wrap gap-2.5">
              <AnswerInput value={answer} onChange={setAnswer} placeholder={`${event.answerPrefix}{...}`} />
              <Button type="submit" look="primary" pending={send.pending} className="max-sm:flex-1">
                {staff ? 'Probar respuesta' : 'Enviar respuesta'}
              </Button>
            </div>
          </Field>
          {attemptsLeft !== null && maxAttempts !== null && (
            <p className="mt-2.5 text-muted">
              {attemptsLeft === 1 ? 'Te queda' : 'Te quedan'} {attemptsLeft} de{' '}
              {plural(maxAttempts, 'intento', 'intentos')}.
            </p>
          )}
          {message}
        </>
      )}
    </form>
  );
}

/** Qué pide un reto cuando no basta una respuesta, y cuánto falta. */
function Parts({ rule, parts, byTeams }: { rule: SolveRule; parts: AnswerParts; byTeams: boolean }) {
  const { done, total } = parts;
  return (
    <div className="mb-4">
      <p>{rule === 'members' ? membersText(parts) : answersText(parts, byTeams)}</p>
      {total > 0 && total <= 12 && (
        <span aria-hidden className="mt-2.5 flex max-w-90 gap-1">
          {Array.from({ length: total }, (_, index) => (
            <span
              // biome-ignore lint/suspicious/noArrayIndexKey: son marcas iguales
              key={index}
              className={cn('h-2 flex-1 rounded-full', index < done ? 'bg-good' : 'bg-line')}
            />
          ))}
        </span>
      )}
    </div>
  );
}

function answersText({ done, total }: AnswerParts, byTeams: boolean): string {
  const asked = `Este reto pide ${total} respuestas, en cualquier orden.`;
  if (done === 0) return `${asked} Envíalas de una en una.`;
  const missing = total - done;
  return `${asked} ${byTeams ? 'Tu equipo encontró' : 'Encontraste'} ${done}: ${missing === 1 ? 'falta' : 'faltan'} ${missing}.`;
}

function membersText({ done, waiting }: AnswerParts): string {
  const rule = 'Se resuelve cuando responde bien cada integrante del equipo.';
  if (done === 0 || waiting.length === 0) return rule;
  const names = new Intl.ListFormat('es').format(waiting);
  return `${rule} ${waiting.length === 1 ? 'Falta' : 'Faltan'} ${names}.`;
}

/** Cuenta atrás hasta recuperar los intentos. */
function RetryWait({ until, onEnd }: { until: string; onEnd: () => void }) {
  const left = Date.parse(until) - useNow(useOrg().now);
  const isOver = left <= 0;
  // biome-ignore lint/correctness/useExhaustiveDependencies: avisa una sola vez, al terminar la espera
  useEffect(() => {
    if (!isOver) return;
    const timer = setTimeout(onEnd, 1000);
    return () => clearTimeout(timer);
  }, [isOver]);
  return (
    <Notice>
      {isOver ? (
        'Ya se puede volver a responder…'
      ) : (
        <>
          Podrás volver a responder en{' '}
          <strong className="tnum whitespace-nowrap">{formatDuration(left, true)}</strong>.
        </>
      )}
    </Notice>
  );
}

const AnswerInput = (props: { value: string; onChange: (value: string) => void; placeholder: string }) => (
  <Input
    value={props.value}
    onChange={(event) => props.onChange(event.target.value)}
    placeholder={props.placeholder}
    autoComplete="off"
    autoCapitalize="none"
    autoCorrect="off"
    spellCheck={false}
    className="flex-1 basis-58 font-mono"
  />
);
