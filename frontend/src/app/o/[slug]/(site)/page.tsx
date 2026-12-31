import {
  eventModeLabels,
  isStaff,
  type OrgProfile,
  plural,
  registrationDescriptions,
} from '@innovaverso/contracts';
import type { ReactNode } from 'react';
import { Sky } from '@/components/brand/sky';
import { CountdownFigure } from '@/components/site/countdown';
import { ButtonLink } from '@/components/ui/button';
import { Markdown } from '@/components/ui/markdown';
import { Notice } from '@/components/ui/notice';
import { Panel, PanelTitle } from '@/components/ui/panel';
import { eventMetadata } from '@/lib/seo';
import { getOrg } from '@/lib/server-api';
import { formatMoment, zoneName } from '@/lib/time';

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const org = await getOrg((await params).slug);
  return eventMetadata(org.slug, org.name, org.event.name);
}

export default async function HomePage({ params }: { params: Promise<{ slug: string }> }) {
  const org = await getOrg((await params).slug);
  const { event, viewer } = org;
  const moment = (date: string) => formatMoment(date, org.timeZone);
  const facts: [string, ReactNode][] = [
    ['Empieza', moment(event.startsAt)],
    ['Termina', moment(event.endsAt)],
    ['Hora de', zoneName(org.timeZone)],
    [
      'Se participa',
      event.mode === 'teams' && event.maxTeamSize > 1
        ? `${eventModeLabels.teams}, de hasta ${plural(event.maxTeamSize, 'persona', 'personas')}`
        : eventModeLabels[event.mode],
    ],
    ['Inscripción', registrationDescriptions[event.registration]],
    ['Las respuestas', <code key="format">{`${event.answerPrefix}{...}`}</code>],
  ];
  return (
    <>
      <section className="relative overflow-hidden">
        <Sky />
        <div className="wrap relative flex flex-wrap items-end justify-between gap-x-12 gap-y-8 pt-14 pb-12 sm:pt-24 sm:pb-16">
          <div className="max-w-[760px]">
            <p className="font-semibold text-accent">{org.name}</p>
            <h1 className="display mt-1 text-[42px] leading-[1.05] wrap-anywhere sm:text-[68px]">
              {event.name}
            </h1>
            <NextStep org={org} />
          </div>
          <CountdownFigure />
        </div>
      </section>
      <div className="wrap grid items-start gap-6 lg:grid-cols-[1fr_400px]">
        <div className="flex min-w-0 flex-col gap-6">
          {viewer?.blocked && (
            <Notice tone="bad">La organización bloqueó tu acceso. Habla con quien organiza el evento.</Notice>
          )}
          {event.description || org.welcome ? (
            <Panel>
              {org.welcome && <Markdown className="text-lg">{org.welcome}</Markdown>}
              {event.description && (
                <Markdown className={org.welcome ? 'mt-5 border-line border-t pt-5' : 'text-lg'}>
                  {event.description}
                </Markdown>
              )}
            </Panel>
          ) : (
            <HowItWorks prefix={event.answerPrefix} />
          )}
        </div>
        <Panel>
          <PanelTitle>El evento</PanelTitle>
          <dl className="mt-3">
            {facts.map(([label, value]) => (
              <div
                key={label}
                className="flex flex-wrap justify-between gap-x-6 border-line border-t py-2.5 first:border-t-0"
              >
                <dt className="text-muted">{label}</dt>
                <dd className="font-semibold">{value}</dd>
              </div>
            ))}
          </dl>
        </Panel>
      </div>
    </>
  );
}

function HowItWorks({ prefix }: { prefix: string }) {
  return (
    <Panel>
      <PanelTitle>Cómo se juega</PanelTitle>
      <ol className="mt-4 flex flex-col gap-3">
        {[
          'Elige un reto. Cada uno esconde una respuesta que hay que descubrir.',
          `Envíala con su formato, por ejemplo ${prefix}{respuesta}.`,
          'Suma los puntos del reto y enciende su estrella. Los más difíciles valen más.',
        ].map((step, index) => (
          <li key={step} className="flex gap-3.5">
            <span className="display text-accent">{index + 1}</span>
            <span>{step}</span>
          </li>
        ))}
      </ol>
    </Panel>
  );
}

/** Lo que le toca hacer ahora a cada persona. */
function NextStep({ org }: { org: OrgProfile }) {
  const { event, viewer } = org;
  const started = event.phase !== 'upcoming';
  const ended = event.phase === 'ended';
  const canJoin = !ended && (event.registration === 'open' || event.registration === 'code');
  const actions: [href: string, label: string][] = [];

  if (viewer?.blocked) return null;
  if (isStaff(viewer?.role)) actions.push(['/admin', 'Administrar'], ['/retos', 'Ver los retos']);
  else if (!viewer) {
    if (canJoin) actions.push(['/registro', 'Participar']);
    actions.push(['/entrar', 'Entrar']);
    if (event.publicScoreboard) actions.push(['/marcador', ended ? 'Ver los resultados' : 'Ver el marcador']);
  } else if (!viewer.enrolled) {
    if (canJoin) actions.push(['/registro', 'Inscribirme']);
    if (viewer.role && started) actions.push(['/retos', 'Ver los retos']);
  } else if (ended) actions.push(['/marcador', 'Ver los resultados'], ['/retos', 'Repasar los retos']);
  else {
    if (!viewer.team) actions.push(['/equipo', 'Crear o unirme a un equipo']);
    if (started) actions.push(['/retos', 'Ver los retos']);
    if (viewer.team) actions.push(['/equipo', event.mode === 'teams' ? 'Mi equipo' : 'Mis resultados']);
  }
  return (
    <div className="mt-7 flex flex-wrap gap-2.5">
      {actions.map(([href, label], index) => (
        <ButtonLink key={href} href={href} look={index === 0 ? 'primary' : 'plain'}>
          {label}
        </ButtonLink>
      ))}
    </div>
  );
}
