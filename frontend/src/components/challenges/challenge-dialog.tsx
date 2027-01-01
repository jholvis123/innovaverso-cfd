'use client';

import {
  type AnswerResult,
  type ChallengeCard,
  type ChallengeDetail,
  type ChallengeHint,
  type ChallengeSolve,
  difficultyLabels,
  formatNumber,
  formatSize,
  isStaff,
  plural,
  type WebCopy,
} from '@innovaverso/contracts';
import { Download, ExternalLink } from 'lucide-react';
import Link from 'next/link';
import { type FormEvent, type ReactNode, useCallback, useEffect, useState } from 'react';
import { Constellation } from '@/components/brand/constellation';
import { celebrate } from '@/components/effects/celebrate';
import { useOrg, useOrgPath } from '@/components/org-context';
import { Button, ButtonAnchor, ButtonLink } from '@/components/ui/button';
import { CopyButton } from '@/components/ui/copy-button';
import { ConfirmButton, Dialog } from '@/components/ui/dialog';
import { Field, Input, Segments } from '@/components/ui/field';
import { Markdown } from '@/components/ui/markdown';
import { Notice } from '@/components/ui/notice';
import { useToast } from '@/components/ui/toast';
import { ApiError, api } from '@/lib/api';
import { formatAgo } from '@/lib/time';
import { useNow } from '@/lib/use-now';
import { useSubmit } from '@/lib/use-submit';

export function ChallengeDialog(props: {
  challenge: ChallengeCard | undefined;
  /** Los retos de su categoría, para dibujar la constelación al resolverlo. */
  siblings: ChallengeCard[];
  onClose: () => void;
  onGo: (id: string) => void;
  onSolved: (id: string) => void;
}) {
  const { challenge, siblings, onClose, onGo, onSolved } = props;
  const [tab, setTab] = useState<'reto' | 'aciertos'>('reto');
  if (!challenge) return null;
  const { id, name, category, difficulty, points, solveCount } = challenge;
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
      <Segments
        label="Vista"
        value={tab}
        onChange={setTab}
        className="w-max"
        options={[
          { value: 'reto', label: 'Reto' },
          { value: 'aciertos', label: `Quién lo resolvió (${solveCount})` },
        ]}
      />
      {tab === 'aciertos' ? (
        <Solvers id={id} />
      ) : (
        <Statement challenge={challenge} siblings={siblings} onGo={onGo} onSolved={onSolved} />
      )}
    </Dialog>
  );
}

function Solvers({ id }: { id: string }) {
  const path = useOrgPath();
  const { now: loadedAt, event } = useOrg();
  const now = useNow(loadedAt, 30_000);
  const [solves, setSolves] = useState<ChallengeSolve[] | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    api
      .get<ChallengeSolve[]>(`${path}/challenges/${id}/solves`)
      .then(setSolves)
      .catch((failure) => setError(messageOf(failure)));
  }, [path, id]);

  if (error)
    return (
      <Notice tone="bad" className="mt-5">
        {error}
      </Notice>
    );
  if (!solves) return <Loading />;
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

const Loading = () => (
  <p role="status" className="mt-5 text-muted">
    Cargando…
  </p>
);

const messageOf = (failure: unknown) =>
  failure instanceof ApiError ? failure.message : 'Algo falló. Vuelve a intentarlo.';

function Statement(props: {
  challenge: ChallengeCard;
  siblings: ChallengeCard[];
  onGo: (id: string) => void;
  onSolved: (id: string) => void;
}) {
  const { challenge, siblings, onGo, onSolved } = props;
  const path = useOrgPath();
  const [detail, setDetail] = useState<ChallengeDetail | null>(null);
  const [error, setError] = useState('');
  const load = useCallback(
    () =>
      api
        .get<ChallengeDetail>(`${path}/challenges/${challenge.id}`)
        .then(setDetail)
        .catch((failure) => setError(messageOf(failure))),
    [path, challenge.id],
  );
  // `locked` cambia si el equipo resuelve el requisito mientras esta ventana está abierta.
  // biome-ignore lint/correctness/useExhaustiveDependencies: solo hace falta como aviso de que hay que volver a pedirlo
  useEffect(() => {
    load();
  }, [load, challenge.locked]);

  if (error)
    return (
      <Notice tone="bad" className="mt-5">
        {error}
      </Notice>
    );
  if (!detail) return <Loading />;
  if (detail.locked) return <Locked requires={detail.requires} onGo={onGo} />;

  const changeHint = (hint: ChallengeHint) =>
    setDetail({ ...detail, hints: detail.hints.map((item) => (item.id === hint.id ? hint : item)) });
  return (
    <>
      {detail.description && <Markdown className="my-5 text-lg">{detail.description}</Markdown>}
      {detail.connectionInfo && <Connection text={detail.connectionInfo} />}
      {detail.hasWebCopy && <WebSite id={challenge.id} canReset={detail.canReset} />}
      {detail.files.map((file) => (
        <Row key={file.id}>
          <span className="min-w-0 flex-1 font-mono wrap-anywhere">{file.name}</span>
          <span className="text-muted">{formatSize(file.size)}</span>
          <ButtonAnchor size="sm" href={file.url} download aria-label={`Descargar ${file.name}`}>
            <Download aria-hidden className="size-4.5" />
            Descargar
          </ButtonAnchor>
        </Row>
      ))}
      {detail.hints.map((hint, index) => (
        <Hint
          key={hint.id}
          challengeId={challenge.id}
          hint={hint}
          title={detail.hints.length === 1 ? 'Pista.' : `Pista ${index + 1}.`}
          onOpened={changeHint}
        />
      ))}
      <Answer
        challenge={{ ...challenge, ...detail, solved: challenge.solved || detail.solved }}
        siblings={siblings}
        onResult={(result) => {
          setDetail({ ...detail, attemptsLeft: result.attemptsLeft ?? detail.attemptsLeft });
          if (result.result === 'correct' || result.result === 'already_solved') onSolved(challenge.id);
        }}
      />
    </>
  );
}

const Row = ({ children }: { children: ReactNode }) => (
  <div className="flex flex-wrap items-center gap-x-3.5 gap-y-2 border-line border-t py-2.5">{children}</div>
);

function Locked(props: { requires: ChallengeDetail['requires']; onGo: (id: string) => void }) {
  const pending = props.requires.filter((item) => !item.solved);
  const names = new Intl.ListFormat('es').format(pending.map((item) => `«${item.name}»`));
  return (
    <Notice
      className="mt-5"
      action={
        <span className="flex flex-wrap gap-2.5">
          {pending.map((item) => (
            <Button key={item.id} look="primary" onClick={() => props.onGo(item.id)}>
              {pending.length === 1 ? 'Ir a ese reto' : `Ir a «${item.name}»`}
            </Button>
          ))}
        </span>
      }
    >
      Para abrirlo, resuelve antes {names}.
    </Notice>
  );
}

/** Un reto que está en otro servidor: una dirección que se abre o instrucciones que se copian. */
function Connection({ text }: { text: string }) {
  const url = /^https?:\/\/\S+$/.test(text) ? text : undefined;
  return (
    <Row>
      <Markdown className="min-w-0 flex-1 basis-60 font-mono wrap-anywhere">{text}</Markdown>
      <CopyButton text={text} />
      {url && (
        <ButtonAnchor size="sm" look="primary" href={url} target="_blank" rel="noreferrer">
          <ExternalLink aria-hidden className="size-4.5" />
          Abrir la página
        </ButtonAnchor>
      )}
    </Row>
  );
}

/** Abre la copia del sitio que le toca a este equipo. */
function WebSite({ id, canReset }: { id: string; canReset: boolean }) {
  const path = useOrgPath();
  const toast = useToast();
  const [url, setUrl] = useState('');
  const request = async (action: 'copy' | 'copy/reset') => {
    const copy = await api.post<WebCopy>(`${path}/challenges/${id}/${action}`);
    setUrl(copy.url);
    return copy.url;
  };
  const open = useSubmit(async () => {
    window.open(await request('copy'), '_blank', 'noreferrer');
  });
  return (
    <>
      <Row>
        <span className="min-w-0 flex-1 basis-60 wrap-anywhere">
          {url ? (
            <a href={url} target="_blank" rel="noreferrer" className="font-mono underline underline-offset-4">
              {url}
            </a>
          ) : (
            <>
              <strong className="font-bold">Sitio del reto.</strong> Es una copia solo para ti y tu equipo.
            </>
          )}
        </span>
        {url && <CopyButton text={url} />}
        {canReset && (
          <ConfirmButton
            danger={false}
            title="¿Empezar de nuevo?"
            description="Se borra todo lo que tu equipo hizo en su copia del sitio. La dirección y la respuesta no cambian."
            confirm="Empezar de nuevo"
            onConfirm={async () => {
              await request('copy/reset');
              toast('La copia está como al principio');
            }}
          >
            Reiniciar
          </ConfirmButton>
        )}
        <Button size="sm" look={url ? 'plain' : 'primary'} onClick={open.run} pending={open.pending}>
          <ExternalLink aria-hidden className="size-4.5" />
          {url ? 'Abrir otra vez' : 'Abrir el sitio'}
        </Button>
      </Row>
      {open.error && (
        <Notice tone="bad" className="mb-3">
          {open.error.message}
        </Notice>
      )}
    </>
  );
}

function Hint(props: {
  challengeId: string;
  hint: ChallengeHint;
  title: string;
  onOpened: (hint: ChallengeHint) => void;
}) {
  const { challengeId, hint, title, onOpened } = props;
  const { event } = useOrg();
  const path = useOrgPath();
  const [asking, setAsking] = useState(false);
  const unlock = useSubmit(async () => {
    onOpened(await api.post<ChallengeHint>(`${path}/challenges/${challengeId}/hints/${hint.id}`));
    setAsking(false);
  });
  const price = plural(hint.cost, 'punto', 'puntos');
  return (
    <>
      <Row>
        <div className="min-w-0 flex-1 basis-60">
          <strong className="font-bold">{title}</strong>{' '}
          {hint.content !== null ? (
            <Markdown className="inline-block align-top">{hint.content}</Markdown>
          ) : asking ? (
            `¿Abrirla y gastar ${price} de tu equipo?`
          ) : hint.cost > 0 ? (
            `Cuesta ${price}.`
          ) : (
            'Gratis.'
          )}
        </div>
        {!hint.unlocked && event.phase !== 'ended' && (
          <span className="flex flex-none gap-2.5">
            {asking && (
              <Button size="sm" onClick={() => setAsking(false)}>
                No
              </Button>
            )}
            <Button
              size="sm"
              look={asking ? 'primary' : 'plain'}
              pending={unlock.pending}
              onClick={() => (hint.cost > 0 && !asking ? setAsking(true) : unlock.run())}
            >
              {asking ? 'Sí, abrirla' : 'Ver pista'}
            </Button>
          </span>
        )}
      </Row>
      {unlock.error && (
        <Notice tone="bad" className="mb-3">
          {unlock.error.message}
        </Notice>
      )}
    </>
  );
}

function Answer(props: {
  challenge: ChallengeDetail;
  siblings: ChallengeCard[];
  onResult: (result: AnswerResult) => void;
}) {
  const { challenge, siblings, onResult } = props;
  const { event, viewer } = useOrg();
  const path = useOrgPath();
  const [answer, setAnswer] = useState('');
  const [result, setResult] = useState<AnswerResult | null>(null);
  const staff = isStaff(viewer?.role);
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

  const solvedNow = result?.result === 'correct';
  if (solvedNow)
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
        {event.mode === 'teams' ? 'Tu equipo ya resolvió este reto.' : 'Ya resolviste este reto.'}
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
  if (challenge.attemptsLeft === 0 && !staff)
    return (
      <Notice tone="bad" className="mt-4">
        {result?.message ?? 'Tu equipo ya usó todos los intentos de este reto.'}
      </Notice>
    );
  const good = result?.result === 'test_correct' || result?.result === 'already_solved';
  const failure = send.error?.fields.answer ? null : send.error?.message;
  return (
    <form onSubmit={submit} noValidate className="mt-2 border-line border-t pt-5">
      <Field label="Tu respuesta" error={send.error?.fields.answer}>
        <div className="flex flex-wrap gap-2.5">
          <AnswerInput value={answer} onChange={setAnswer} placeholder={`${event.answerPrefix}{...}`} />
          <Button type="submit" look="primary" pending={send.pending} className="max-sm:flex-1">
            {staff ? 'Probar respuesta' : 'Enviar respuesta'}
          </Button>
        </div>
      </Field>
      {challenge.attemptsLeft !== null && challenge.maxAttempts !== null && (
        <p className="mt-2.5 text-muted">
          {challenge.attemptsLeft === 1 ? 'Te queda' : 'Te quedan'} {challenge.attemptsLeft} de{' '}
          {plural(challenge.maxAttempts, 'intento', 'intentos')}.
        </p>
      )}
      {(result || failure) && (
        <Notice tone={good ? 'good' : 'bad'} className="mt-4">
          {failure ?? result?.message}
        </Notice>
      )}
    </form>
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
