'use client';

import { type OrgProfile, type Overview, plural, registrationLabels } from '@innovaverso/contracts';
import type { ReactNode } from 'react';
import { Constellation } from '@/components/brand/constellation';
import { useOrg } from '@/components/org-context';
import { Button, ButtonLink } from '@/components/ui/button';
import { CopyButton } from '@/components/ui/copy-button';
import { Panel, PanelTitle } from '@/components/ui/panel';
import { formatCode } from '@/lib/format';
import { formatMoment } from '@/lib/time';
import { CopyInvite } from './copy-invite';

interface Step {
  id: string;
  title: string;
  detail: ReactNode;
  done: boolean;
  /** Sin hacerlo, la guía también se puede dar por terminada. */
  optional?: boolean;
  action: ReactNode;
}

const link = (href: string, text: string) => (
  <ButtonLink size="sm" href={href}>
    {text}
  </ButtonLink>
);

/** Lo que falta para que la página esté lista. Cada paso se marca solo, al hacerlo de verdad. */
export function firstSteps(org: OrgProfile, overview: Overview, joinCode: string | null): Step[] {
  const { event, logoUrl, timeZone } = org;
  const { visibleChallenges, people, helpers } = overview;
  return [
    {
      id: 'marca',
      title: 'Pon tu marca',
      detail: 'Sube tu logotipo y elige los colores de la página.',
      done: logoUrl !== null,
      action: link('/admin/marca', logoUrl ? 'Cambiar' : 'Subir el logotipo'),
    },
    {
      id: 'retos',
      title: 'Publica tus retos',
      detail:
        visibleChallenges > 0
          ? `Hay ${plural(visibleChallenges, 'reto publicado', 'retos publicados')}.`
          : 'Pueden ser preguntas, archivos o páginas web. Las tuyas se suben en un .zip.',
      done: visibleChallenges > 0,
      action: link('/admin/retos', visibleChallenges > 0 ? 'Ver los retos' : 'Crear un reto'),
    },
    {
      id: 'evento',
      title: 'Revisa la fecha y quién puede entrar',
      detail: `Empieza el ${formatMoment(event.startsAt, timeZone)}. Inscripción: ${registrationLabels[event.registration].toLowerCase()}.`,
      done: true,
      action: link('/admin/ajustes', 'Cambiar'),
    },
    {
      id: 'participantes',
      title: 'Invita a los participantes',
      ...invitation(event.registration, people, joinCode),
      done: people > 0,
    },
    {
      id: 'ayuda',
      title: 'Suma a quien te ayude',
      detail:
        helpers > 0
          ? `${plural(helpers, 'persona más organiza', 'personas más organizan')} contigo o ya tienen su invitación.`
          : 'Si no trabajas a solas, invita a quien vaya a crear retos o a organizar contigo.',
      done: helpers > 0,
      optional: true,
      action: link('/admin/invitaciones', 'Invitar'),
    },
  ];
}

function invitation(
  registration: OrgProfile['event']['registration'],
  people: number,
  joinCode: string | null,
): Pick<Step, 'detail' | 'action'> {
  const enrolled = people > 0 && `Ya hay ${plural(people, 'persona inscrita', 'personas inscritas')}. `;
  if (registration === 'code' && joinCode) {
    const code = formatCode(joinCode);
    return {
      detail: (
        <>
          {enrolled}Se inscriben solos con el código{' '}
          <code className="font-mono whitespace-nowrap text-ink">{code}</code>.
        </>
      ),
      action: <CopyInvite code={code} />,
    };
  }
  if (registration === 'open')
    return {
      detail: <>{enrolled}Cualquiera que tenga la dirección se puede inscribir.</>,
      action: <CopyButton label="Copiar enlace" text={() => `${window.location.origin}/registro`} />,
    };
  if (registration === 'invite')
    return {
      detail: <>{enrolled}Solo entra quien reciba un enlace de invitación.</>,
      action: link('/admin/invitaciones', 'Crear un enlace'),
    };
  return {
    detail: <>{enrolled}La inscripción está cerrada: nadie más puede entrar.</>,
    action: link('/admin/ajustes', 'Abrir la inscripción'),
  };
}

export function FirstSteps({ steps, onHide }: { steps: Step[]; onHide: () => void }) {
  const required = steps.filter((step) => !step.optional);
  const ready = required.filter((step) => step.done).length;
  return (
    <Panel className="mb-5">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
        <div className="min-w-0 flex-1 basis-55">
          <PanelTitle>Primeros pasos</PanelTitle>
          <p className="text-muted">
            {ready} de {required.length} listos. Esta guía se va sola cuando termines.
          </p>
        </div>
        <Constellation
          name="Primeros pasos"
          stars={required.map(({ id, done }) => ({ id, lit: done }))}
          className="mx-2 h-10 w-32 max-sm:hidden"
        />
        <Button look="link" size="sm" onClick={onHide}>
          Ocultar
        </Button>
      </div>
      <ol className="mt-2">
        {steps.map((step) => (
          <li
            key={step.id}
            className="flex flex-wrap items-center gap-x-4 gap-y-2.5 border-line border-b py-3.5 last:border-b-0 last:pb-0"
          >
            <span aria-hidden className="relative size-5.5 flex-none">
              <span className="star" data-lit={step.done || undefined} style={{ left: '50%', top: '50%' }} />
            </span>
            <div className="min-w-0 flex-1 basis-55">
              <div className="font-bold">
                {step.title}
                {step.done && <span className="ml-2 font-semibold text-good text-note">Listo</span>}
                {!step.done && step.optional && (
                  <span className="ml-2 font-normal text-muted text-note">Opcional</span>
                )}
              </div>
              <div className="text-muted">{step.detail}</div>
            </div>
            {step.action}
          </li>
        ))}
      </ol>
    </Panel>
  );
}

/** Sus pasos, mientras falte alguno de los necesarios. */
export function useFirstSteps(overview: Overview, joinCode: string | null): Step[] {
  const steps = firstSteps(useOrg(), overview, joinCode);
  return steps.some((step) => !step.done && !step.optional) ? steps : [];
}
