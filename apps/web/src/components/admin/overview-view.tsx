'use client';

import {
  type ActivityRow,
  formatNumber,
  hasRole,
  type Overview,
  type OverviewAlert,
  plural,
  type SubmissionRow,
} from '@innovaverso/contracts';
import { useRouter } from 'next/navigation';
import { type ReactNode, useEffect } from 'react';
import { useLiveData } from '@/components/live/live-provider';
import { useOrg, useOrgPath } from '@/components/org-context';
import { Button, ButtonLink } from '@/components/ui/button';
import { ConfirmButton } from '@/components/ui/dialog';
import { Empty, Notice } from '@/components/ui/notice';
import { Figures, Panel, PanelTitle } from '@/components/ui/panel';
import { useToast } from '@/components/ui/toast';
import { api } from '@/lib/api';
import { formatCode } from '@/lib/format';
import { formatDuration, formatMoment, formatShort } from '@/lib/time';
import { useNow } from '@/lib/use-now';
import { useSubmit } from '@/lib/use-submit';
import { AdminHeading } from './admin-heading';
import { CopyInvite } from './copy-invite';
import { RhythmChart } from './rhythm-chart';
import { SubmissionTable } from './submission-table';

const refreshEvery = 30_000;

export function OverviewView({ initial, joinCode }: { initial: Overview; joinCode: string }) {
  const { event, viewer } = useOrg();
  const path = useOrgPath();
  const [overview, reload] = useLiveData(`${path}/admin/overview`, initial, [
    'scoreboard',
    'challenges',
    'event',
  ]);
  // Los fallos no se avisan en vivo: el resumen los va a buscar.
  useEffect(() => {
    const timer = setInterval(() => !document.hidden && reload(), refreshEvery);
    return () => clearInterval(timer);
  }, [reload]);
  const isAdmin = hasRole(viewer?.role, 'admin');
  const { teams, people, submissions, solves, visibleChallenges } = overview;
  const byTeams = event.mode === 'teams';
  return (
    <>
      <AdminHeading title="Resumen" intro={<EventStatus />}>
        {isAdmin && <PauseButton />}
        <ButtonLink href="/admin/retos/nuevo" look="primary">
          Nuevo reto
        </ButtonLink>
      </AdminHeading>
      {event.phase === 'paused' && (
        <Notice tone="bad" className="mb-5">
          Los envíos están en pausa. Se pueden leer los retos, pero nadie puede responder.
        </Notice>
      )}
      <Figures
        items={[
          {
            label: byTeams ? 'Equipos' : 'Participantes',
            value: formatNumber(teams),
            note: byTeams ? plural(people, 'persona inscrita', 'personas inscritas') : 'en el evento',
          },
          { label: 'Envíos', value: formatNumber(submissions), note: 'respuestas recibidas' },
          {
            label: 'Aciertos',
            value: formatNumber(solves),
            note:
              submissions > 0
                ? `${Math.round((100 * solves) / submissions)} % de los envíos`
                : 'todavía ninguno',
          },
          { label: 'Retos', value: formatNumber(visibleChallenges), note: 'publicados' },
        ]}
      />
      {isAdmin && event.registration === 'code' && event.phase !== 'ended' && <JoinCode code={joinCode} />}
      <div className="mt-5 grid gap-5 xl:grid-cols-[1.2fr_1fr]">
        <Alerts alerts={overview.alerts} onFixed={reload} />
        <RhythmChart rhythm={overview.rhythm} />
        <LatestSubmissions rows={overview.latest} />
        <RecentChanges rows={overview.changes} isAdmin={isAdmin} />
      </div>
    </>
  );
}

function EventStatus() {
  const { event, timeZone, now: loadedAt } = useOrg();
  const now = useNow(loadedAt, 15_000);
  const [start, end] = [Date.parse(event.startsAt), Date.parse(event.endsAt)];
  if (now < start)
    return `Empieza el ${formatMoment(event.startsAt, timeZone)}. Faltan ${formatDuration(start - now)}.`;
  if (now < end)
    return `Termina el ${formatMoment(event.endsAt, timeZone)}. Quedan ${formatDuration(end - now)}.`;
  return `El evento terminó el ${formatMoment(event.endsAt, timeZone)}.`;
}

function PauseButton() {
  const { event } = useOrg();
  const path = useOrgPath();
  const router = useRouter();
  const setPaused = async (paused: boolean) => {
    await api.post(`${path}/admin/event/pause`, { paused });
    router.refresh();
  };
  const resume = useSubmit(() => setPaused(false));
  if (event.phase === 'paused')
    return (
      <Button onClick={resume.run} pending={resume.pending}>
        Reanudar los envíos
      </Button>
    );
  if (event.phase !== 'running') return null;
  return (
    <ConfirmButton
      size="md"
      danger={false}
      title="¿Pausar los envíos?"
      description="Los participantes seguirán viendo los retos, pero nadie podrá responder hasta que reanudes. El tiempo del evento sigue corriendo."
      confirm="Pausar"
      onConfirm={() => setPaused(true)}
    >
      Pausar los envíos
    </ConfirmButton>
  );
}

function JoinCode({ code }: { code: string }) {
  const text = formatCode(code);
  return (
    <Panel className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-3 py-4 sm:py-4">
      <span className="font-bold">Código para inscribirse</span>
      <code className="font-mono text-xl tracking-wider">{text}</code>
      <span className="ml-auto">
        <CopyInvite code={text} />
      </span>
    </Panel>
  );
}

function Alerts({ alerts, onFixed }: { alerts: OverviewAlert[]; onFixed: () => void }) {
  return (
    <Panel>
      <div className="flex min-h-11 items-center justify-between gap-3">
        <PanelTitle>Necesita tu atención</PanelTitle>
        <span role="status" className="flex-none text-muted">
          {alerts.length === 0 ? 'Todo en orden' : plural(alerts.length, 'aviso', 'avisos')}
        </span>
      </div>
      {alerts.length === 0 ? (
        <p className="mt-1 text-muted">
          Aquí aparecen los retos que nadie logra resolver, las respuestas que fallan por una tilde y las que
          se repiten entre equipos.
        </p>
      ) : (
        <ul className="mt-1">
          {alerts.map((alert) => (
            <li
              key={alert.id}
              className="flex flex-wrap items-center gap-x-4 gap-y-2.5 border-line border-b py-4 last:border-b-0 last:pb-0"
            >
              <span aria-hidden className="relative size-5.5 flex-none">
                <span className="star" data-lit style={{ left: '50%', top: '50%' }} />
              </span>
              <div className="min-w-0 flex-1 basis-55">
                <div className="font-bold wrap-anywhere">{alert.title}</div>
                <div className="text-muted">{alert.detail}</div>
              </div>
              <AlertAction alert={alert} onFixed={onFixed} />
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

function AlertAction({ alert, onFixed }: { alert: OverviewAlert; onFixed: () => void }) {
  const { viewer } = useOrg();
  const path = useOrgPath();
  const toast = useToast();
  const fix = (action: string, done: string) => async () => {
    await api.post(`${path}/admin/alerts/${alert.challengeId}/${action}`);
    toast(done);
    onFixed();
  };
  if (alert.fix === 'accept_near_misses' && hasRole(viewer?.role, 'admin'))
    return (
      <ConfirmButton
        danger={false}
        title="¿Dar por buenas esas respuestas?"
        description="Quienes fallaron solo por una tilde o una mayúscula suman los puntos desde la hora en que respondieron. Desde ahora, el reto acepta esas diferencias."
        confirm="Darlas por buenas"
        onConfirm={fix('accept-near-misses', 'Respuestas aceptadas')}
      >
        Darlas por buenas
      </ConfirmButton>
    );
  if (alert.fix === 'remove_requirements')
    return (
      <ConfirmButton
        danger={false}
        title={`¿Abrir «${alert.title}» para todos?`}
        description="El reto deja de exigir que antes se resuelva otro. Puedes volver a ponerlo al editar el reto."
        confirm="Abrirlo"
        onConfirm={fix('remove-requirements', 'El reto ya está abierto para todos')}
      >
        Abrirlo para todos
      </ConfirmButton>
    );
  if (alert.kind === 'shared_answer')
    return (
      <ButtonLink size="sm" href={`/admin/envios?reto=${alert.challengeId}&resultado=incorrectas`}>
        Ver los envíos
      </ButtonLink>
    );
  return (
    <ButtonLink size="sm" href={alert.challengeId ? `/admin/retos/${alert.challengeId}` : '/admin/retos'}>
      {alert.challengeId ? 'Revisar el reto' : 'Ver los retos'}
    </ButtonLink>
  );
}

const PanelWithLink = (props: { title: string; link: ReactNode; children: ReactNode }) => (
  <Panel>
    <div className="flex min-h-11 items-center justify-between gap-3">
      <PanelTitle>{props.title}</PanelTitle>
      {props.link}
    </div>
    {props.children}
  </Panel>
);

function LatestSubmissions({ rows }: { rows: SubmissionRow[] }) {
  return (
    <PanelWithLink
      title="Últimos envíos"
      link={
        rows.length > 0 && (
          <ButtonLink look="link" size="sm" href="/admin/envios">
            Ver todos
          </ButtonLink>
        )
      }
    >
      {rows.length === 0 ? (
        <p className="mt-1 text-muted">Todavía nadie envió una respuesta.</p>
      ) : (
        <SubmissionTable rows={rows} compact />
      )}
    </PanelWithLink>
  );
}

function RecentChanges({ rows, isAdmin }: { rows: ActivityRow[]; isAdmin: boolean }) {
  return (
    <PanelWithLink
      title="Cambios recientes"
      link={
        isAdmin && (
          <ButtonLink look="link" size="sm" href="/admin/actividad">
            Ver todos
          </ButtonLink>
        )
      }
    >
      {rows.length === 0 ? (
        <Empty className="mt-3 p-4">Sin cambios todavía.</Empty>
      ) : (
        <ActivityList rows={rows} />
      )}
    </PanelWithLink>
  );
}

/** Quién hizo qué y cuándo. */
export function ActivityList({ rows }: { rows: ActivityRow[] }) {
  const { timeZone } = useOrg();
  return (
    <ul className="mt-2">
      {rows.map((row) => (
        <li key={row.id} className="border-line border-b py-2.5 last:border-b-0 last:pb-0">
          <div className="wrap-anywhere">
            <strong className="font-bold">{row.who}</strong> {row.what}
          </div>
          <time dateTime={row.at} className="text-muted text-note">
            {formatShort(row.at, timeZone)}
          </time>
        </li>
      ))}
    </ul>
  );
}
