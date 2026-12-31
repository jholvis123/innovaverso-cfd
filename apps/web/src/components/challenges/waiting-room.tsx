'use client';

import { Sky } from '@/components/brand/sky';
import { useOrg } from '@/components/org-context';
import { CountdownFigure } from '@/components/site/countdown';
import { ButtonLink } from '@/components/ui/button';
import { formatMoment } from '@/lib/time';

/** Antes de que empiece el evento: la página se abre sola cuando llega la hora. */
export function WaitingRoom() {
  const { event, timeZone, viewer } = useOrg();
  const needsTeam = event.mode === 'teams' && !viewer?.team;
  return (
    <section className="relative overflow-hidden">
      <Sky />
      <div className="wrap relative py-16 sm:py-24">
        <p className="font-semibold text-accent">{event.name}</p>
        <h1 className="display mt-1 text-[38px] leading-[1.08] sm:text-[55px]">
          Los retos todavía no se abren
        </h1>
        <p className="mt-3 max-w-[56ch] text-lg">
          Empiezan el {formatMoment(event.startsAt, timeZone)}. Deja esta página abierta: los retos aparecerán
          solos.
        </p>
        <div className="mt-8 flex flex-wrap items-center gap-5">
          <CountdownFigure />
          {!viewer?.enrolled ? (
            <ButtonLink href="/registro" look="primary">
              Inscribirme
            </ButtonLink>
          ) : (
            needsTeam && (
              <ButtonLink href="/equipo" look="primary">
                Crear o unirme a un equipo
              </ButtonLink>
            )
          )}
        </div>
      </div>
    </section>
  );
}
