import { z } from 'zod';
import { dateSchema, idSchema, lineSchema, pointsSchema, textSchema } from './common.js';
import type { TeamStanding } from './teams.js';
import { normalizeText } from './text.js';
import { WEB_TEMPLATE_IDS, webTemplateConfigSchema } from './web-templates.js';

export const SUGGESTED_CATEGORIES = [
  'Web',
  'Criptografía',
  'Forense',
  'Ingeniería inversa',
  'OSINT',
  'Explotación',
  'Programación',
  'Varios',
] as const;

export const DIFFICULTIES = ['easy', 'medium', 'hard'] as const;
export type Difficulty = (typeof DIFFICULTIES)[number];
export const difficultyLabels: Record<Difficulty, string> = {
  easy: 'Fácil',
  medium: 'Media',
  hard: 'Difícil',
};

/** Qué se entrega además del enunciado y los archivos. */
export const CHALLENGE_KINDS = ['question', 'template', 'site', 'server'] as const;
export type ChallengeKind = (typeof CHALLENGE_KINDS)[number];
export const challengeKindLabels: Record<ChallengeKind, string> = {
  question: 'Pregunta o archivo',
  template: 'Sitio web listo para usar',
  site: 'Tu propia página',
  server: 'Página en otro servidor',
};
/** Retos que abren una copia web para cada equipo. */
export const opensCopy = (kind: ChallengeKind): boolean => kind === 'template' || kind === 'site';

export const CHALLENGE_STATES = ['draft', 'visible', 'hidden'] as const;
export type ChallengeState = (typeof CHALLENGE_STATES)[number];
export const challengeStateLabels: Record<ChallengeState, string> = {
  draft: 'Borrador',
  visible: 'Visible',
  hidden: 'Oculto',
};

export const SCORINGS = ['static', 'decreasing'] as const;
export type Scoring = (typeof SCORINGS)[number];
export const scoringLabels: Record<Scoring, string> = {
  static: 'Fijos',
  decreasing: 'Bajan con cada acierto',
};

export interface ScoringRule {
  scoring: Scoring;
  points: number;
  minPoints: number;
  /** Aciertos necesarios para llegar al mínimo. */
  decay: number;
}

/**
 * Puntos que vale un reto según cuántos equipos lo resolvieron. El primer acierto conserva el valor
 * inicial; después baja poco al principio y más rápido al acercarse al mínimo. Todos los que lo
 * resolvieron valen lo mismo, sin importar el orden.
 */
export function challengeValue(rule: ScoringRule, solves: number): number {
  if (rule.scoring === 'static') return rule.points;
  const floor = Math.min(rule.minPoints, rule.points);
  const progress = Math.min(1, Math.max(0, solves - 1) / Math.max(1, rule.decay - 1));
  return Math.ceil(rule.points - (rule.points - floor) * progress ** 2);
}

/** Qué hace falta para dar un reto por resuelto. */
export const SOLVE_RULES = ['any', 'all', 'members'] as const;
export type SolveRule = (typeof SOLVE_RULES)[number];
export const solveRuleLabels: Record<SolveRule, string> = {
  any: 'Basta una respuesta correcta',
  all: 'Hay que encontrar todas las respuestas',
  members: 'Responde cada integrante del equipo',
};

/** Quién puede leer la explicación de cómo se resuelve. */
export const SOLUTION_TIMES = ['never', 'solved', 'ended', 'always'] as const;
export type SolutionTime = (typeof SOLUTION_TIMES)[number];
export const solutionTimeLabels: Record<SolutionTime, string> = {
  never: 'Solo la organización',
  solved: 'Quien ya lo resolvió',
  ended: 'Todos, cuando termine el evento',
  always: 'Todos, desde el principio',
};

/** Palabras sueltas. Las repetidas cuentan una vez, aunque cambien tildes o mayúsculas. */
const wordsSchema = z
  .array(lineSchema(1, 40))
  .max(12, 'Usa como máximo 12')
  .transform((words) => [...new Map(words.map((word) => [normalizeText(word), word])).values()]);

export const ANSWER_KINDS = ['exact', 'pattern'] as const;
export type AnswerKind = (typeof ANSWER_KINDS)[number];

export const answerRuleSchema = z.object({
  kind: z.enum(ANSWER_KINDS),
  value: z
    .string('Escribe la respuesta')
    .trim()
    .min(1, 'Escribe la respuesta')
    .max(500, 'Usa como máximo 500 caracteres'),
  /** Se acepta aunque cambien mayúsculas o tildes. */
  tolerant: z.boolean(),
});
export type AnswerRule = z.output<typeof answerRuleSchema>;

export const challengeInputSchema = z
  .object({
    name: lineSchema(2, 80),
    category: lineSchema(2, 40),
    difficulty: z.enum(DIFFICULTIES),
    description: textSchema(20_000),
    state: z.enum(CHALLENGE_STATES),
    scoring: z.enum(SCORINGS),
    points: pointsSchema,
    minPoints: pointsSchema,
    decay: z.number().int().min(2, 'Usa al menos 2').max(1000, 'Usa como máximo 1.000'),
    maxAttempts: z.number().int().min(1, 'Usa al menos 1').max(1000).nullable(),
    kind: z.enum(CHALLENGE_KINDS),
    /** Página que subió la organización. */
    siteId: idSchema.nullable(),
    /** Dirección o instrucciones de un reto alojado aparte. */
    connectionInfo: textSchema(500),
    template: z.enum(WEB_TEMPLATE_IDS).nullable(),
    templateConfig: webTemplateConfigSchema.nullable(),
    answers: z.array(answerRuleSchema).max(20, 'Usa como máximo 20 respuestas'),
    solveRule: z.enum(SOLVE_RULES).default('any'),
    hints: z
      .array(
        z.object({
          id: idSchema.optional(),
          title: lineSchema(0, 80).default(''),
          content: textSchema(2000).min(1, 'Escribe la pista'),
          cost: pointsSchema,
        }),
      )
      .max(10, 'Usa como máximo 10 pistas'),
    /** Para abrir una pista hay que haber abierto la anterior. */
    hintsInOrder: z.boolean().default(false),
    requires: z.array(idSchema).max(20),
    moduleId: idSchema.nullable().default(null),
    /** Publicado, pero los participantes lo ven a partir de esta hora. */
    publishAt: dateSchema.nullable().default(null),
    /** El que se propone abrir después de resolver este. */
    nextId: idSchema.nullable().default(null),
    solution: textSchema(20_000).default(''),
    solutionTime: z.enum(SOLUTION_TIMES).default('never'),
    /** Las ven los participantes. */
    tags: wordsSchema.default([]),
    /** Qué enseña el reto: solo lo ve la organización, y con ellos se arma el informe. */
    topics: wordsSchema.default([]),
    /** A quién se le reconoce la autoría. */
    credit: lineSchema(0, 120).default(''),
  })
  .superRefine((challenge, ctx) => {
    if (challenge.scoring === 'decreasing' && challenge.minPoints > challenge.points)
      ctx.addIssue({ code: 'custom', path: ['minPoints'], message: 'No puede superar los puntos iniciales' });
    const { kind } = challenge;
    if (kind === 'template' && !challenge.template)
      ctx.addIssue({ code: 'custom', path: ['template'], message: 'Elige un sitio' });
    if (kind === 'template' && !challenge.templateConfig)
      ctx.addIssue({ code: 'custom', path: ['templateConfig'], message: 'Escribe el nombre del sitio' });
    if (challenge.state !== 'visible') return;
    if (kind === 'site' && !challenge.siteId)
      ctx.addIssue({ code: 'custom', path: ['siteId'], message: 'Sube tu página para poder publicarlo' });
    if (kind === 'server' && !challenge.connectionInfo)
      ctx.addIssue({
        code: 'custom',
        path: ['connectionInfo'],
        message: 'Escribe la dirección para poder publicarlo',
      });
    // En una página propia puede venir dentro de ella: eso lo comprueba quien la tiene guardada.
    if ((kind === 'question' || kind === 'server') && challenge.answers.length === 0)
      ctx.addIssue({
        code: 'custom',
        path: ['answers'],
        message: 'Escribe la respuesta correcta para poder publicarlo',
      });
  });
export type ChallengeInput = z.input<typeof challengeInputSchema>;
export type ChallengeData = z.output<typeof challengeInputSchema>;

export const submitAnswerSchema = z.object({
  answer: z
    .string('Escribe una respuesta antes de enviarla')
    .trim()
    .min(1, 'Escribe una respuesta antes de enviarla')
    .max(1000, 'Usa como máximo 1.000 caracteres'),
});
export type SubmitAnswerInput = z.input<typeof submitAnswerSchema>;

export interface ChallengeCard {
  id: string;
  name: string;
  category: string;
  difficulty: Difficulty;
  moduleId: string | null;
  tags: string[];
  /** Puntos que vale ahora. */
  points: number;
  solveCount: number;
  solved: boolean;
  /** Falta resolver otro reto antes. */
  locked: boolean;
}

/** Todo lo que muestra la página de retos. */
export interface BoardView {
  challenges: ChallengeCard[];
  modules: { id: string; name: string; description: string }[];
  /** La organización eligió en qué orden aparecen. */
  ordered: boolean;
  /** Cuándo aparece el próximo reto programado. */
  nextAt: string | null;
  /** Cómo va el equipo de quien pregunta; `null` si no tiene. */
  team: TeamStanding | null;
}

export interface ChallengeFile {
  id: string;
  name: string;
  size: number;
  url: string;
}

export interface ChallengeHint {
  id: string;
  title: string;
  cost: number;
  unlocked: boolean;
  /** Antes hay que abrir la anterior. */
  waits: boolean;
  /** `null` hasta que el equipo la abre. */
  content: string | null;
}

/** Cuánto lleva el equipo de un reto que pide más de una respuesta. */
export interface AnswerParts {
  done: number;
  total: number;
  /** Quiénes faltan por responder, si responde cada integrante. */
  waiting: string[];
}

export const ratingSchema = z.object({
  positive: z.boolean('Elige una opción'),
  comment: textSchema(1000).default(''),
});
export type RatingInput = z.input<typeof ratingSchema>;

export interface RatingCount {
  up: number;
  down: number;
}

export interface ChallengeDetail extends ChallengeCard {
  description: string;
  credit: string;
  connectionInfo: string;
  /** El reto abre una copia web propia para cada equipo. */
  hasWebCopy: boolean;
  /** Esa copia guarda lo que hace el equipo, y se puede volver a empezar. */
  canReset: boolean;
  files: ChallengeFile[];
  hints: ChallengeHint[];
  maxAttempts: number | null;
  attemptsLeft: number | null;
  /** Cuándo podrá volver a responder un equipo que gastó sus intentos. */
  retryAt: string | null;
  requires: { id: string; name: string; solved: boolean }[];
  solveRule: SolveRule;
  /** `null` si basta una respuesta. */
  parts: AnswerParts | null;
  /** `null` si quien pregunta todavía no puede leerla o no hay ninguna. */
  solution: string | null;
  /** Reto que se propone abrir después de resolver este. */
  next: { id: string; name: string } | null;
  /** Lo que opina quien pregunta; `null` si no ha opinado. */
  rating: z.output<typeof ratingSchema> | null;
  /** Lo que opinan todos; `null` si no es público. */
  ratings: RatingCount | null;
}

export interface AnswerResult {
  result:
    | 'correct'
    | 'incorrect'
    | 'already_solved'
    /** Es correcta, pero el reto pide más respuestas. */
    | 'partial'
    /** Es correcta y ya se había contado. */
    | 'repeated'
    | 'test_correct'
    | 'test_incorrect';
  message: string;
  attemptsLeft: number | null;
}

/** Cómo quedó una respuesta enviada, también después de que la organización la revise. */
export const SUBMISSION_RESULTS = ['correct', 'partial', 'incorrect', 'annulled'] as const;
export type SubmissionResult = (typeof SUBMISSION_RESULTS)[number];
export const submissionResultLabels: Record<SubmissionResult, string> = {
  correct: 'Correcta',
  partial: 'Correcta, faltan otras',
  incorrect: 'Incorrecta',
  annulled: 'Anulada',
};

/** Una respuesta que envió el propio equipo. */
export interface OwnSubmission {
  id: string;
  at: string;
  by: string;
  answer: string;
  result: SubmissionResult;
}

export interface ChallengeSolve {
  teamId: string;
  team: string;
  at: string;
}

export interface WebCopy {
  url: string;
}
