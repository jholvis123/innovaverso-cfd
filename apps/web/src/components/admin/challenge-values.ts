import {
  type AdminChallenge,
  type AnswerRule,
  type ChallengeInput,
  type ChallengeState,
  type Difficulty,
  findWebTemplate,
  type Scoring,
  type WebTemplateId,
} from '@innovaverso/contracts';
import { toNumber } from '@/lib/number';

/** Un reto tal como se escribe en el formulario: los números son texto hasta que se guarda. */
export interface ChallengeValues {
  name: string;
  category: string;
  difficulty: Difficulty;
  description: string;
  scoring: Scoring;
  points: string;
  minPoints: string;
  decay: string;
  maxAttempts: string;
  connectionInfo: string;
  template: WebTemplateId | null;
  siteName: string;
  intro: string;
  answers: (AnswerRule & { key: number })[];
  hints: { key: number; id?: string; content: string; cost: string }[];
  requires: string[];
}
export type ChangeChallenge = (changes: Partial<ChallengeValues>) => void;

let lastKey = 0;
const newKey = () => {
  lastKey += 1;
  return lastKey;
};
export const newAnswer = () => ({ key: newKey(), kind: 'exact' as const, value: '', tolerant: true });
export const newHint = () => ({ key: newKey(), content: '', cost: '10' });

export function toValues(challenge: AdminChallenge | null): ChallengeValues {
  if (!challenge)
    return {
      name: '',
      category: '',
      difficulty: 'easy',
      description: '',
      scoring: 'static',
      points: '100',
      minPoints: '50',
      decay: '10',
      maxAttempts: '',
      connectionInfo: '',
      template: null,
      siteName: '',
      intro: '',
      answers: [newAnswer()],
      hints: [],
      requires: [],
    };
  const { templateConfig, answers, hints } = challenge;
  return {
    name: challenge.name,
    category: challenge.category,
    difficulty: challenge.difficulty,
    description: challenge.description,
    scoring: challenge.scoring,
    points: String(challenge.points),
    minPoints: String(challenge.minPoints),
    decay: String(challenge.decay),
    maxAttempts: challenge.maxAttempts === null ? '' : String(challenge.maxAttempts),
    connectionInfo: challenge.connectionInfo,
    template: challenge.template,
    siteName: templateConfig?.siteName ?? '',
    intro: templateConfig?.intro ?? '',
    answers: answers.length > 0 ? answers.map((answer) => ({ ...answer, key: newKey() })) : [newAnswer()],
    hints: hints.map(({ id, content, cost }) => ({ key: newKey(), id, content, cost: String(cost) })),
    requires: challenge.requires,
  };
}

export function toInput(values: ChallengeValues, state: ChallengeState): ChallengeInput {
  const { template, scoring } = values;
  const points = toNumber(values.points);
  const decreasing = scoring === 'decreasing';
  // Un borrador puede guardarse sin respuesta: solo cuentan las que se empezaron a escribir.
  const answers = values.answers.some((answer) => answer.value.trim()) ? values.answers : [];
  return {
    name: values.name,
    category: values.category,
    difficulty: values.difficulty,
    description: values.description,
    state,
    scoring,
    points,
    // Lo que no se ve en el formulario no puede dar un error: con puntos fijos no se usa.
    minPoints: decreasing ? toNumber(values.minPoints) : points,
    decay: decreasing ? toNumber(values.decay) : 10,
    maxAttempts: values.maxAttempts.trim() === '' ? null : toNumber(values.maxAttempts),
    connectionInfo: template ? '' : values.connectionInfo,
    template,
    templateConfig: template ? { siteName: values.siteName, intro: values.intro } : null,
    answers: template ? [] : answers.map(({ kind, value, tolerant }) => ({ kind, value, tolerant })),
    hints: values.hints.map(({ id, content, cost }) => ({
      ...(id && { id }),
      content,
      cost: toNumber(cost),
    })),
    requires: values.requires,
  };
}

/** Lo que propone una plantilla web. */
const templateTexts = (id: WebTemplateId) => {
  const { description, points, difficulty, hints, config } = findWebTemplate(id);
  return { description, points: String(points), difficulty, hints, ...config };
};

/** Elige una plantilla. Trae sus textos, salvo que la persona ya haya escrito los suyos. */
export function applyTemplate(values: ChallengeValues, id: WebTemplateId | null): Partial<ChallengeValues> {
  const previous = values.template && templateTexts(values.template);
  const untouched = previous
    ? values.description === previous.description &&
      values.hints.map((hint) => hint.content).join() === previous.hints.join()
    : values.description === '' && values.hints.length === 0;
  if (!untouched) return { template: id };
  if (!id) return { template: null, description: '', hints: [] };
  const { hints, ...texts } = templateTexts(id);
  return {
    ...texts,
    template: id,
    category: values.category || 'Web',
    hints: hints.map((content) => ({ ...newHint(), content })),
  };
}
