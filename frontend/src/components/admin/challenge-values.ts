import {
  type AdminChallenge,
  type AnswerRule,
  type ChallengeInput,
  type ChallengeKind,
  type ChallengeState,
  type Difficulty,
  findWebTemplate,
  opensCopy,
  type Scoring,
  type UploadedSite,
  type WebTemplateId,
  webTemplates,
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
  /** Decide cuáles de los datos que siguen se usan. */
  kind: ChallengeKind;
  site: UploadedSite | null;
  connectionInfo: string;
  template: WebTemplateId;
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
      kind: 'question',
      site: null,
      connectionInfo: '',
      template: webTemplates[0]!.id,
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
    kind: challenge.kind,
    site: challenge.site,
    connectionInfo: challenge.connectionInfo,
    template: challenge.template ?? webTemplates[0]!.id,
    siteName: templateConfig?.siteName ?? '',
    intro: templateConfig?.intro ?? '',
    answers: answers.length > 0 ? answers.map((answer) => ({ ...answer, key: newKey() })) : [newAnswer()],
    hints: hints.map(({ id, content, cost }) => ({ key: newKey(), id, content, cost: String(cost) })),
    requires: challenge.requires,
  };
}

/** La respuesta va escondida en la copia de cada equipo: no hace falta escribirla. */
export const answerInCopy = ({ kind, site }: ChallengeValues): boolean =>
  kind === 'template' || (kind === 'site' && Boolean(site?.personal));

export function toInput(values: ChallengeValues, state: ChallengeState): ChallengeInput {
  const { kind, scoring } = values;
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
    kind,
    siteId: kind === 'site' ? (values.site?.id ?? null) : null,
    connectionInfo: kind === 'server' ? values.connectionInfo : '',
    template: kind === 'template' ? values.template : null,
    templateConfig: kind === 'template' ? { siteName: values.siteName, intro: values.intro } : null,
    answers: answerInCopy(values)
      ? []
      : answers.map(({ kind, value, tolerant }) => ({ kind, value, tolerant })),
    hints: values.hints.map(({ id, content, cost }) => ({
      ...(id && { id }),
      content,
      cost: toNumber(cost),
    })),
    requires: values.requires,
  };
}

/** Lo que trae un sitio listo para usar. */
const templateTexts = (id: WebTemplateId) => {
  const { description, points, difficulty, hints, config } = findWebTemplate(id);
  return { description, points: String(points), difficulty, hints, ...config };
};

/** Elige el tipo de reto. Un sitio listo trae sus textos, salvo que la persona ya haya escrito los suyos. */
export function chooseKind(
  values: ChallengeValues,
  kind: ChallengeKind,
  template = values.template,
): Partial<ChallengeValues> {
  const before = values.kind === 'template' ? templateTexts(values.template) : { description: '', hints: [] };
  const untouched =
    values.description === before.description &&
    values.hints.map((hint) => hint.content).join() === before.hints.join();
  const choice = { kind, template, category: values.category || (opensCopy(kind) ? 'Web' : '') };
  if (!untouched) return choice;
  if (kind !== 'template') return { ...choice, description: '', hints: [] };
  const { hints, ...texts } = templateTexts(template);
  return { ...choice, ...texts, hints: hints.map((content) => ({ ...newHint(), content })) };
}
