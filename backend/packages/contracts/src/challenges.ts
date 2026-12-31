import { z } from 'zod';
import { idSchema, lineSchema, pointsSchema, textSchema } from './common.js';
import type { TeamStanding } from './teams.js';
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
    /** Dirección o instrucciones de un reto alojado aparte. */
    connectionInfo: textSchema(500),
    template: z.enum(WEB_TEMPLATE_IDS).nullable(),
    templateConfig: webTemplateConfigSchema.nullable(),
    answers: z.array(answerRuleSchema).max(20, 'Usa como máximo 20 respuestas'),
    hints: z
      .array(
        z.object({
          id: idSchema.optional(),
          content: textSchema(2000).min(1, 'Escribe la pista'),
          cost: pointsSchema,
        }),
      )
      .max(10, 'Usa como máximo 10 pistas'),
    requires: z.array(idSchema).max(20),
  })
  .superRefine((challenge, ctx) => {
    if (challenge.scoring === 'decreasing' && challenge.minPoints > challenge.points)
      ctx.addIssue({ code: 'custom', path: ['minPoints'], message: 'No puede superar los puntos iniciales' });
    if (challenge.template && !challenge.templateConfig)
      ctx.addIssue({ code: 'custom', path: ['templateConfig'], message: 'Escribe el nombre del sitio' });
    if (challenge.state === 'visible' && !challenge.template && challenge.answers.length === 0)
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
  cost: number;
  unlocked: boolean;
  /** `null` hasta que el equipo la abre. */
  content: string | null;
}

export interface ChallengeDetail extends ChallengeCard {
  description: string;
  connectionInfo: string;
  /** El reto abre una copia web propia para cada equipo. */
  hasWebCopy: boolean;
  files: ChallengeFile[];
  hints: ChallengeHint[];
  maxAttempts: number | null;
  attemptsLeft: number | null;
  requires: { id: string; name: string; solved: boolean }[];
}

export interface AnswerResult {
  result: 'correct' | 'incorrect' | 'already_solved' | 'test_correct' | 'test_incorrect';
  message: string;
  attemptsLeft: number | null;
}

export interface ChallengeSolve {
  teamId: string;
  team: string;
  at: string;
}

export interface WebCopy {
  url: string;
}
