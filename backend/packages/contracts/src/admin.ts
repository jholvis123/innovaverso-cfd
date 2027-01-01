import { z } from 'zod';
import { playerPasswordSchema, ROLES, type Role, usernameSchema } from './accounts.js';
import type {
  AnswerRule,
  ChallengeFile,
  ChallengeKind,
  ChallengeState,
  Difficulty,
  Scoring,
} from './challenges.js';
import { answerRuleSchema, CHALLENGE_STATES, submitAnswerSchema } from './challenges.js';
import { dateSchema, idSchema, lineSchema, pageQuerySchema, textSchema } from './common.js';
import type { Division, EventMode, EventPhase, EventSummary, Registration } from './events.js';
import { type FieldValues, fieldValuesSchema } from './fields.js';
import type { UploadedSite } from './sites.js';
import {
  WEB_TEMPLATE_IDS,
  type WebTemplateConfig,
  type WebTemplateId,
  webTemplateConfigSchema,
} from './web-templates.js';

// Resumen

export type AlertKind =
  'no_solves' | 'locked_for_most' | 'near_misses' | 'shared_answer' | 'no_visible_challenges';

export interface OverviewAlert {
  id: string;
  kind: AlertKind;
  title: string;
  detail: string;
  challengeId: string | null;
  /** Cambio que resuelve el aviso con un botón, si lo hay. */
  fix: 'accept_near_misses' | 'remove_requirements' | null;
}

export interface Overview {
  phase: EventPhase;
  teams: number;
  people: number;
  solves: number;
  submissions: number;
  visibleChallenges: number;
  /** Quienes ayudan a organizar, con las invitaciones que todavía se pueden usar. */
  helpers: number;
  alerts: OverviewAlert[];
  /** Aciertos y fallos en tramos iguales de tiempo. */
  rhythm: { from: string; to: string; correct: number; incorrect: number }[];
  latest: SubmissionRow[];
  changes: ActivityRow[];
}

// Retos

export interface AdminChallengeRow {
  id: string;
  name: string;
  category: string;
  difficulty: Difficulty;
  points: number;
  state: ChallengeState;
  scoring: Scoring;
  kind: ChallengeKind;
  solves: number;
  /** Respuestas enviadas, correctas o no. */
  attempts: number;
}

export interface AdminChallenge {
  id: string;
  name: string;
  category: string;
  difficulty: Difficulty;
  description: string;
  state: ChallengeState;
  scoring: Scoring;
  points: number;
  minPoints: number;
  decay: number;
  maxAttempts: number | null;
  kind: ChallengeKind;
  site: UploadedSite | null;
  connectionInfo: string;
  template: WebTemplateId | null;
  templateConfig: WebTemplateConfig | null;
  answers: AnswerRule[];
  hints: { id: string; content: string; cost: number }[];
  requires: string[];
  files: ChallengeFile[];
  solves: number;
}

export const challengeStatesSchema = z.object({
  ids: z.array(idSchema).min(1, 'Elige al menos un reto').max(200),
  state: z.enum(CHALLENGE_STATES),
});

// Probar un reto mientras se escribe, aunque todavía no esté guardado

/** Lo que hace falta para abrir una copia de prueba. */
export const testCopySchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('template'),
    template: z.enum(WEB_TEMPLATE_IDS),
    templateConfig: webTemplateConfigSchema,
  }),
  z.object({ kind: z.literal('site'), siteId: idSchema }),
]);
export type TestCopyInput = z.input<typeof testCopySchema>;
export type TestCopyData = z.output<typeof testCopySchema>;

export const answerTestSchema = submitAnswerSchema.extend({
  answers: z.array(answerRuleSchema).max(20),
  /** La respuesta es la que está escondida en la copia de prueba. */
  inCopy: z.boolean(),
});
export type AnswerTestInput = z.input<typeof answerTestSchema>;

export interface AnswerTest {
  correct: boolean;
  message: string;
}

// Envíos

export const submissionQuerySchema = pageQuerySchema.extend({
  result: z.enum(['all', 'correct', 'incorrect']).default('all'),
  challengeId: idSchema.optional(),
  teamId: idSchema.optional(),
});

export interface SubmissionRow {
  id: string;
  at: string;
  team: { id: string; name: string };
  person: string;
  challenge: { id: string; name: string };
  answer: string;
  correct: boolean;
  /** Es la respuesta que se entregó a otro equipo. */
  sharedFrom: string | null;
}

// Personas

export const PERSON_FILTERS = [
  'all',
  'staff',
  'enrolled',
  'notEnrolled',
  'noTeam',
  'incomplete',
  'blocked',
] as const;
export type PersonFilter = (typeof PERSON_FILTERS)[number];
export const personFilterLabels: Record<PersonFilter, string> = {
  all: 'Todas',
  staff: 'Equipo organizador',
  enrolled: 'Inscritas en este evento',
  notEnrolled: 'Sin inscribir en este evento',
  noTeam: 'Inscritas sin equipo',
  incomplete: 'Con datos por completar',
  blocked: 'Bloqueadas',
};

export const peopleQuerySchema = pageQuerySchema.extend({
  filter: z.enum(PERSON_FILTERS).default('all'),
});

export const personUpdateSchema = z.object({
  role: z.enum(ROLES).optional(),
  blocked: z.boolean().optional(),
  displayName: lineSchema(2, 40).optional(),
  username: usernameSchema.optional(),
  /** Pasa a la persona a otro equipo; `null` la deja sin equipo. */
  teamId: idSchema.nullable().optional(),
  details: fieldValuesSchema.optional(),
});

const maxAtOnce = 500;
const idsSchema = (none: string) => z.array(idSchema).min(1, none).max(maxAtOnce);

export const peopleIdsSchema = z.object({ ids: idsSchema('Elige al menos una persona') });
export const peopleUpdateSchema = peopleIdsSchema.extend({ blocked: z.boolean() });

/** Persona que añade la organización. Entra con un usuario, sin correo. */
export const newPersonSchema = z.object({
  displayName: lineSchema(2, 40),
  /** Sin usuario, se crea uno a partir del nombre. */
  username: usernameSchema.optional(),
  /** Sin contraseña, se crea una. */
  password: playerPasswordSchema.optional(),
  /** Nombre de su equipo. Si todavía no existe, se crea. */
  team: lineSchema(2, 40).optional(),
  divisionId: idSchema.optional(),
  details: fieldValuesSchema.optional(),
});
export type NewPersonInput = z.input<typeof newPersonSchema>;

export const newPeopleSchema = z.object({
  people: z
    .array(newPersonSchema)
    .min(1, 'Añade al menos una persona')
    .max(maxAtOnce, `Añade como máximo ${maxAtOnce} personas a la vez`),
});
export type NewPeopleInput = z.input<typeof newPeopleSchema>;

/** Lo que hay que entregar a cada persona. La contraseña solo se ve esta vez. */
export interface Credentials {
  id: string;
  name: string;
  username: string;
  password: string;
  team: string | null;
}

export interface AdminPerson {
  id: string;
  name: string;
  login: string;
  role: Role;
  blocked: boolean;
  team: { id: string; name: string } | null;
  joinedAt: string;
  /** Está inscrita en el evento actual. */
  enrolled: boolean;
  /** Entra con usuario, sin correo: la organización puede darle una contraseña nueva. */
  hasUsername: boolean;
  /** Le faltan datos obligatorios: se le piden antes de ver los retos. */
  incomplete: boolean;
}

/** Cómo le va a una persona o a un equipo con cada reto publicado. */
export interface ChallengeProgress {
  id: string;
  name: string;
  category: string;
  points: number;
  state: 'solved' | 'tried' | 'pending';
  /** Respuestas que envió, correctas o no. */
  attempts: number;
  solvedAt: string | null;
  /** Quién lo resolvió. */
  by: string | null;
}

export interface AdminPersonDetail extends AdminPerson {
  details: FieldValues;
  /** Su parte en el evento actual; `null` si no está inscrita. En equipo, cuenta lo que envió ella. */
  progress: ChallengeProgress[] | null;
}

export const invitationSchema = z.object({
  role: z.enum(['player', 'author', 'admin']),
  note: textSchema(80),
  maxUses: z
    .number('Escribe un número')
    .int('Usa un número entero')
    .min(1, 'Usa al menos 1')
    .max(1000, 'Usa como máximo 1.000'),
  days: z
    .number('Escribe un número')
    .int('Usa un número entero')
    .min(1, 'Usa al menos 1 día')
    .max(90, 'Usa como máximo 90 días'),
});
export type InvitationInput = z.input<typeof invitationSchema>;

export interface AdminInvitation {
  id: string;
  role: Role;
  note: string;
  uses: number;
  maxUses: number;
  expiresAt: string;
  createdAt: string;
}

/** Un enlace secreto: se muestra una sola vez. */
export interface SecretLink {
  url: string;
  expiresAt: string;
}

// Equipos

export const teamUpdateSchema = z.object({
  name: lineSchema(2, 40).optional(),
  divisionId: idSchema.nullable().optional(),
  hidden: z.boolean().optional(),
  banned: z.boolean().optional(),
  /** Persona que encabeza el equipo. */
  captainId: idSchema.optional(),
  details: fieldValuesSchema.optional(),
});

export const newTeamSchema = z.object({
  name: lineSchema(2, 40),
  divisionId: idSchema.nullable(),
  details: fieldValuesSchema.optional(),
});
export type NewTeamInput = z.input<typeof newTeamSchema>;

export const teamIdsSchema = z.object({ ids: idsSchema('Elige al menos un equipo') });
export const teamsUpdateSchema = teamIdsSchema.extend({
  hidden: z.boolean().optional(),
  banned: z.boolean().optional(),
  divisionId: idSchema.nullable().optional(),
});

export const awardSchema = z.object({
  points: z
    .number('Escribe un número')
    .int('Usa un número entero')
    .min(-100_000, 'Quita como máximo 100.000')
    .max(100_000, 'Da como máximo 100.000')
    .refine((points) => points !== 0, 'Escribe un número distinto de 0'),
  reason: lineSchema(2, 120),
});
export type AwardInput = z.input<typeof awardSchema>;

export interface AdminTeam {
  id: string;
  name: string;
  division: Division | null;
  members: { id: string; name: string; isCaptain: boolean }[];
  points: number;
  position: number | null;
  hidden: boolean;
  banned: boolean;
  joinCode: string;
  awards: { id: string; points: number; reason: string; at: string }[];
}

export interface AdminTeamDetail extends AdminTeam {
  details: FieldValues;
  progress: ChallengeProgress[];
}

// Evento y marca

export interface AdminEvent extends EventSummary {
  joinCode: string;
  paused: boolean;
  maxPeople: number | null;
  maxTeams: number | null;
}

export interface EventListItem {
  id: string;
  name: string;
  startsAt: string;
  endsAt: string;
  mode: EventMode;
  registration: Registration;
  isCurrent: boolean;
  challenges: number;
  teams: number;
  people: number;
}

export const copyEventSchema = z
  .object({
    name: lineSchema(3, 80),
    startsAt: dateSchema,
    endsAt: dateSchema,
    /** Copia los retos del evento actual, sin las respuestas enviadas. */
    copyChallenges: z.boolean(),
    /** Inscribe a las mismas personas, con los mismos equipos. */
    copyPeople: z.boolean().default(false),
  })
  .refine((event) => new Date(event.endsAt) > new Date(event.startsAt), {
    path: ['endsAt'],
    error: 'Tiene que terminar después de empezar',
  });
export type CopyEventInput = z.input<typeof copyEventSchema>;
export type CopyEvent = z.output<typeof copyEventSchema>;

// Informes

export interface Report {
  challenges: {
    id: string;
    name: string;
    category: string;
    difficulty: Difficulty;
    solves: number;
    /** Equipos que enviaron al menos una respuesta. */
    tried: number;
    attempts: number;
    /** Minutos entre el inicio del evento y el primer acierto. */
    firstSolveMinutes: number | null;
  }[];
  divisions: { name: string; teams: number; averagePoints: number; averageSolves: number }[];
  /** Porcentaje de aciertos posibles que se lograron en cada categoría. */
  categories: { name: string; challenges: number; solvedShare: number }[];
  teams: number;
}

// Registro de cambios

export interface ActivityRow {
  id: string;
  at: string;
  who: string;
  what: string;
}
