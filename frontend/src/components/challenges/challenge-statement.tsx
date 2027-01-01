'use client';

import {
  type ChallengeCard,
  type ChallengeDetail,
  type ChallengeHint,
  formatSize,
  plural,
  type WebCopy,
} from '@innovaverso/contracts';
import { Download, ExternalLink } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useLive } from '@/components/live/live-provider';
import { useOrg, useOrgPath } from '@/components/org-context';
import { Button, ButtonAnchor } from '@/components/ui/button';
import { CopyButton } from '@/components/ui/copy-button';
import { ConfirmButton } from '@/components/ui/dialog';
import { Markdown } from '@/components/ui/markdown';
import { Notice } from '@/components/ui/notice';
import { useToast } from '@/components/ui/toast';
import { api, messageOf } from '@/lib/api';
import { useSubmit } from '@/lib/use-submit';
import { Afterwards } from './challenge-afterwards';
import { Answer } from './challenge-answer';
import { ChallengeLabels, hintTitle } from './challenge-labels';
import { Row } from './row';

/** El reto: enunciado, material, pistas y respuesta. */
export function Statement(props: {
  challenge: ChallengeCard;
  siblings: ChallengeCard[];
  onGo: (id: string) => void;
  onSolved: (id: string) => void;
}) {
  const { challenge, siblings, onGo, onSolved } = props;
  const { detail, setDetail, error, load } = useDetail(challenge);
  if (!detail && error)
    return (
      <Notice tone="bad" className="mt-5">
        {error}
      </Notice>
    );
  if (!detail)
    return (
      <p role="status" className="mt-5 text-muted">
        Cargando…
      </p>
    );
  if (detail.locked) return <Locked requires={detail.requires} onGo={onGo} />;

  const solved = challenge.solved || detail.solved;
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
          title={hintTitle(hint.title, index, detail.hints.length)}
          onOpened={(opened) => {
            const hints = detail.hints.map((item) => (item.id === opened.id ? opened : item));
            setDetail({ ...detail, hints });
            // La que seguía ya se puede abrir.
            load();
          }}
        />
      ))}
      <Answer
        challenge={{ ...detail, solved }}
        siblings={siblings}
        onExpired={load}
        onResult={({ result, attemptsLeft }) => {
          setDetail({ ...detail, attemptsLeft: attemptsLeft ?? detail.attemptsLeft });
          if (result === 'test_correct' || result === 'test_incorrect') return;
          if (result === 'correct' || result === 'already_solved') onSolved(challenge.id);
          // Cambia lo que falta, lo que se puede leer y cuándo se puede volver a responder.
          load();
        }}
      />
      <Afterwards detail={{ ...detail, solved }} onGo={onGo} />
      <ChallengeLabels tags={detail.tags} credit={detail.credit} className="mt-5" />
    </>
  );
}

function useDetail({ id, locked, solved }: ChallengeCard) {
  const path = `${useOrgPath()}/challenges/${id}`;
  const [detail, setDetail] = useState<ChallengeDetail | null>(null);
  const [error, setError] = useState('');
  const load = useCallback(
    () =>
      api
        .get<ChallengeDetail>(path)
        .then(setDetail)
        // Si ya se estaba viendo, se queda como estaba.
        .catch((failure) => setError(messageOf(failure))),
    [path],
  );
  // `locked` y `solved` cambian si el equipo avanza en otro equipo o teléfono con esta ventana abierta.
  // biome-ignore lint/correctness/useExhaustiveDependencies: solo avisan de que hay que volver a pedirlo
  useEffect(() => {
    load();
  }, [load, locked, solved]);

  // Alguien del equipo abrió una pista o dio una parte de la respuesta. Los aciertos ajenos no cuentan aquí.
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useLive((message) => {
    if (message.type !== 'scoreboard' || timer.current) return;
    timer.current = setTimeout(
      () => {
        timer.current = undefined;
        load();
      },
      300 + Math.random() * message.within,
    );
  }, load);
  useEffect(() => () => clearTimeout(timer.current), []);
  return { detail, setDetail, error, load };
}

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
  const byTeams = useOrg().event.mode === 'teams';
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
              <strong className="font-bold">Sitio del reto.</strong> Es una copia solo para{' '}
              {byTeams ? 'ti y tu equipo' : 'ti'}.
            </>
          )}
        </span>
        {url && <CopyButton text={url} />}
        {canReset && (
          <ConfirmButton
            danger={false}
            title="¿Empezar de nuevo?"
            description={`Se borra todo lo que ${byTeams ? 'tu equipo hizo' : 'hiciste'} en ${byTeams ? 'su' : 'tu'} copia del sitio. La dirección y la respuesta no cambian.`}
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
  const offer = hint.waits
    ? 'Se abre después de la anterior.'
    : asking
      ? `¿Abrirla y gastar ${price}${event.mode === 'teams' ? ' de tu equipo' : ''}?`
      : hint.cost > 0
        ? `Cuesta ${price}.`
        : 'Gratis.';
  return (
    <>
      <Row>
        <div className="min-w-0 flex-1 basis-60">
          <strong className="font-bold">{title}</strong>{' '}
          {hint.content === null ? (
            offer
          ) : (
            <Markdown className="inline-block align-top">{hint.content}</Markdown>
          )}
        </div>
        {!hint.unlocked && !hint.waits && event.phase !== 'ended' && (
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
