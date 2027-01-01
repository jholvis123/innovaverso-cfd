import { type AdminEvent, type Division, type EventSummary, eventPhase } from '@innovaverso/contracts';
import type { EventRow, OrgContext } from '../core/context.js';
import { forbidden } from '../core/errors.js';

export function eventSummary(event: EventRow, divisions: Division[]): EventSummary {
  return {
    id: event.id,
    name: event.name,
    description: event.description,
    mode: event.mode,
    registration: event.registration,
    maxTeamSize: event.maxTeamSize,
    emailDomains: event.emailDomains,
    teamCreation: event.teamCreation,
    nameChanges: event.nameChanges,
    startsAt: event.startsAt.toISOString(),
    endsAt: event.endsAt.toISOString(),
    freezeAt: event.freezeAt?.toISOString() ?? null,
    phase: eventPhase(event),
    showSubmissions: event.showSubmissions,
    retryMinutes: event.retryMinutes,
    ratings: event.ratings,
    answerPrefix: event.answerPrefix,
    publicScoreboard: event.publicScoreboard,
    divisions,
  };
}

export const adminEvent = (event: EventRow, divisions: Division[]): AdminEvent => ({
  ...eventSummary(event, divisions),
  joinCode: event.joinCode,
  paused: event.paused,
  maxPeople: event.maxPeople,
  maxTeams: event.maxTeams,
});

/** Hora a la que quedó congelado el marcador público, o `null` si se mueve con normalidad. */
export function frozenAt(event: EventRow, now = new Date()): Date | null {
  return event.freezeAt && event.freezeAt <= now ? event.freezeAt : null;
}

export function requireNotEnded({ event }: OrgContext): void {
  if (eventPhase(event) === 'ended') throw forbidden('event_ended', 'El evento ya terminó.');
}

/** Los retos se ven desde que empieza el evento; después de terminar siguen visibles para repasarlos. */
export function requireStarted({ event }: OrgContext): void {
  if (eventPhase(event) === 'upcoming') throw forbidden('event_not_started', 'El evento todavía no empieza.');
}

export function requireRunning(ctx: OrgContext): void {
  requireStarted(ctx);
  requireNotEnded(ctx);
  if (eventPhase(ctx.event) === 'paused')
    throw forbidden(
      'event_paused',
      'La organización puso los envíos en pausa. Guarda tu respuesta y prueba en unos minutos.',
    );
}
