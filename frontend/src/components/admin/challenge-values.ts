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
  type SolutionTime,
  type SolveRule,
  type UploadedSite,
  type WebTemplateId,
  webTemplates,
} from '@innovaverso/contracts';
import { toNumber } from '@/lib/number';
import { fromLocalInput, toLocalInput } from '@/lib/time';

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
  /** Decide cuáles de los datos que siguen se usan. */
  kind: ChallengeKind;
  site: UploadedSite | null;
  connectionInfo: string;
  template: WebTemplateId;
  siteName: string;
  intro: string;
  answers: (AnswerRule & { key: number })[];
  solveRule: SolveRule;
  /** Vacío: sin límite. */
  maxAttempts: string;
  hints: HintValues[];
  hintsInOrder: boolean;
  /** Vacío: sin módulo. */
  moduleId: string;
  /** En la hora de la organización. Vacío: en cuanto se publica. */
  publishAt: string;
  requires: string[];
  /** Vacío: ninguno. */
  nextId: string;
  solution: string;
  solutionTime: SolutionTime;
  /** Separadas por comas, igual que los temas. */
  tags: string;
  topics: string;
  credit: string;
}
export interface HintValues {
  key: number;
  id?: string;
  title: string;
  content: string;
  cost: string;
}
export type ChangeChallenge = (changes: Partial<ChallengeValues>) => void;

let lastKey = 0;
const newKey = () => {
  lastKey += 1;
  return lastKey;
};
export const newAnswer = () => ({ key: newKey(), kind: 'exact' as const, value: '', tolerant: true });
export const newHint = (): HintValues => ({ key: newKey(), title: '', content: '', cost: '10' });

/** «redes, linux» → las palabras, sin las vacías. */
export const wordsOf = (text: string): string[] => text.split(/[,;\n]/).flatMap((word) => word.trim() || []);

export function toValues(challenge: AdminChallenge | null, timeZone: string): ChallengeValues {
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
      kind: 'question',
      site: null,
      connectionInfo: '',
      template: webTemplates[0]!.id,
      siteName: '',
      intro: '',
      answers: [newAnswer()],
      solveRule: 'any',
      maxAttempts: '',
      hints: [],
      hintsInOrder: false,
      moduleId: '',
      publishAt: '',
      requires: [],
      nextId: '',
      solution: '',
      solutionTime: 'never',
      tags: '',
      topics: '',
      credit: '',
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
    kind: challenge.kind,
    site: challenge.site,
    connectionInfo: challenge.connectionInfo,
    template: challenge.template ?? webTemplates[0]!.id,
    siteName: templateConfig?.siteName ?? '',
    intro: templateConfig?.intro ?? '',
    answers: answers.length > 0 ? answers.map((answer) => ({ ...answer, key: newKey() })) : [newAnswer()],
    solveRule: challenge.solveRule,
    maxAttempts: challenge.maxAttempts === null ? '' : String(challenge.maxAttempts),
    hints: hints.map(({ cost, ...hint }) => ({ ...hint, key: newKey(), cost: String(cost) })),
    hintsInOrder: challenge.hintsInOrder,
    moduleId: challenge.moduleId ?? '',
    publishAt: challenge.publishAt ? toLocalInput(challenge.publishAt, timeZone) : '',
    requires: challenge.requires,
    nextId: challenge.nextId ?? '',
    solution: challenge.solution,
    solutionTime: challenge.solutionTime,
    tags: challenge.tags.join(', '),
    topics: challenge.topics.join(', '),
    credit: challenge.credit,
  };
}

/** La respuesta va escondida en la copia de cada equipo: no hace falta escribirla. */
export const answerInCopy = ({ kind, site }: ChallengeValues): boolean =>
  kind === 'template' || (kind === 'site' && Boolean(site?.personal));

export function toInput(values: ChallengeValues, state: ChallengeState, timeZone: string): ChallengeInput {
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
    solveRule: values.solveRule,
    hints: values.hints.map(({ id, title, content, cost }) => ({
      ...(id && { id }),
      title,
      content,
      cost: toNumber(cost),
    })),
    hintsInOrder: values.hintsInOrder,
    requires: values.requires,
    moduleId: values.moduleId || null,
    publishAt: values.publishAt ? fromLocalInput(values.publishAt, timeZone) : null,
    nextId: values.nextId || null,
    solution: values.solution,
    solutionTime: values.solutionTime,
    tags: wordsOf(values.tags),
    topics: wordsOf(values.topics),
    credit: values.credit,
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
