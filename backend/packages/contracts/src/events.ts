import { z } from 'zod';
import { dateSchema, idSchema, lineSchema, textSchema } from './common.js';

export const EVENT_MODES = ['teams', 'individual'] as const;
export type EventMode = (typeof EVENT_MODES)[number];
export const eventModeLabels: Record<EventMode, string> = { teams: 'Por equipos', individual: 'Individual' };

export const REGISTRATIONS = ['code', 'open', 'invite', 'closed'] as const;
export type Registration = (typeof REGISTRATIONS)[number];
export const registrationLabels: Record<Registration, string> = {
  code: 'Con código',
  open: 'Abierta',
  invite: 'Con invitación',
  closed: 'Cerrada',
};
export const registrationDescriptions: Record<Registration, string> = {
  code: 'Entra quien reciba el código. No se pide correo.',
  open: 'Entra cualquiera que tenga la dirección. Se pide correo.',
  invite: 'Entra solo quien reciba un enlace de invitación.',
  closed: 'Nadie más se puede inscribir.',
};

export type EventPhase = 'upcoming' | 'running' | 'paused' | 'ended';
export const eventPhaseLabels: Record<EventPhase, string> = {
  upcoming: 'Por empezar',
  running: 'En curso',
  paused: 'Envíos en pausa',
  ended: 'Terminado',
};

/** Qué pasa con las opiniones de quienes resolvieron un reto. */
export const RATING_MODES = ['off', 'private', 'public'] as const;
export type RatingMode = (typeof RATING_MODES)[number];
export const ratingModeLabels: Record<RatingMode, string> = {
  off: 'No se piden',
  private: 'Solo las ve la organización',
  public: 'El total se ve en cada reto',
};

type EventClock = { startsAt: Date | string; endsAt: Date | string; paused: boolean };

export function eventPhase(event: EventClock, now: Date = new Date()): EventPhase {
  const time = now.getTime();
  if (time >= new Date(event.endsAt).getTime()) return 'ended';
  if (time < new Date(event.startsAt).getTime()) return 'upcoming';
  return event.paused ? 'paused' : 'running';
}

const maxDivisions = 40;
const tooManyDivisions = `Usa como máximo ${maxDivisions} divisiones`;
const repeatedDivisions = 'Hay divisiones repetidas';
const areDifferent = (names: string[]) =>
  new Set(names.map((name) => name.toLowerCase())).size === names.length;

/** Dominio de correo que se acepta: `empresa.com` o, con todos los que cuelgan de él, `*.edu.bo`. */
const emailDomainSchema = z
  .string()
  .trim()
  .toLowerCase()
  .transform((text) => text.replace(/^@/, ''))
  .pipe(
    z
      .string()
      .max(253)
      .regex(/^(\*\.)?([a-z0-9-]+\.)+[a-z]{2,}$/, 'Escribe dominios como empresa.com o *.edu.bo'),
  );

/** Con la lista vacía vale cualquier correo. */
export function isEmailAllowed(email: string, domains: readonly string[]): boolean {
  const domain = email.slice(email.lastIndexOf('@') + 1).toLowerCase();
  return (
    domains.length === 0 ||
    domains.some((item) => (item.startsWith('*.') ? domain.endsWith(item.slice(1)) : domain === item))
  );
}

/** Cuántas personas o equipos caben; `null` si no hay tope. */
const seatsSchema = z
  .number('Escribe un número')
  .int('Usa un número entero')
  .min(1, 'Usa al menos 1')
  .max(100_000, 'Usa como máximo 100.000')
  .nullable();

const eventFields = z.object({
  name: lineSchema(3, 80),
  startsAt: dateSchema,
  endsAt: dateSchema,
  mode: z.enum(EVENT_MODES, 'Elige cómo se participa'),
  registration: z.enum(REGISTRATIONS, 'Elige quién puede entrar'),
});

const endsAfterStart = (event: { startsAt: string; endsAt: string }) =>
  new Date(event.endsAt) > new Date(event.startsAt);
const endError = { path: ['endsAt'], error: 'Tiene que terminar después de empezar' };

export const newEventSchema = eventFields
  .extend({
    divisions: z
      .array(lineSchema(1, 40))
      .max(maxDivisions, tooManyDivisions)
      .refine(areDifferent, repeatedDivisions)
      .default([]),
  })
  .refine(endsAfterStart, endError);
export type NewEventInput = z.input<typeof newEventSchema>;
export type NewEvent = z.output<typeof newEventSchema>;

export const eventSettingsSchema = eventFields
  .extend({
    description: textSchema(4000),
    maxTeamSize: z
      .number('Escribe un número')
      .int('Usa un número entero')
      .min(1, 'Usa al menos 1')
      .max(20, 'Usa como máximo 20'),
    /** Topes de la inscripción. Lo que añade la organización a mano no los tiene en cuenta. */
    maxPeople: seatsSchema,
    maxTeams: seatsSchema,
    emailDomains: z.array(emailDomainSchema).max(50, 'Usa como máximo 50 dominios'),
    /** Los participantes arman sus equipos. Si no, los arma la organización. */
    teamCreation: z.boolean(),
    /** Cada quien puede cambiar su nombre y el de su equipo. */
    nameChanges: z.boolean(),
    /** El marcador público deja de moverse a partir de esta hora. */
    freezeAt: dateSchema.nullable(),
    /** El marcador se puede ver sin entrar. */
    publicScoreboard: z.boolean(),
    /** Cada equipo puede ver las respuestas que ya envió. */
    showSubmissions: z.boolean(),
    /** Minutos que espera un equipo que gastó sus intentos; `null`: ya no puede responder. */
    retryMinutes: z
      .number('Escribe un número')
      .int('Usa un número entero')
      .min(1, 'Usa al menos 1 minuto')
      .max(10_080, 'Usa como máximo 10.080 minutos, que son 7 días')
      .nullable(),
    ratings: z.enum(RATING_MODES),
    /** Lo que va antes de las llaves: `flag` → `flag{...}`. */
    answerPrefix: z
      .string()
      .trim()
      .regex(/^[A-Za-z0-9_]{1,20}$/, 'Usa de 1 a 20 letras sin tildes, números o guion bajo'),
    /** Se conservan las que ya existen (con `id`), se crean las nuevas y se quitan las que faltan. */
    divisions: z
      .array(z.object({ id: idSchema.optional(), name: lineSchema(1, 40) }))
      .max(maxDivisions, tooManyDivisions)
      .refine((list) => areDifferent(list.map(({ name }) => name)), repeatedDivisions),
  })
  .refine(endsAfterStart, endError)
  .refine((event) => !event.freezeAt || new Date(event.freezeAt) < new Date(event.endsAt), {
    path: ['freezeAt'],
    error: 'Tiene que ser antes de que termine el evento',
  });
export type EventSettingsInput = z.input<typeof eventSettingsSchema>;

export interface Division {
  id: string;
  name: string;
}

export interface EventSummary {
  id: string;
  name: string;
  description: string;
  mode: EventMode;
  registration: Registration;
  maxTeamSize: number;
  emailDomains: string[];
  teamCreation: boolean;
  nameChanges: boolean;
  startsAt: string;
  endsAt: string;
  freezeAt: string | null;
  phase: EventPhase;
  showSubmissions: boolean;
  retryMinutes: number | null;
  ratings: RatingMode;
  answerPrefix: string;
  publicScoreboard: boolean;
  divisions: Division[];
}
