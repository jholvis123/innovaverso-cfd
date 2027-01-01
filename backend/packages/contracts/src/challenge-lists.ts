import type { AnswerRule, ChallengeInput, ChallengeState, Difficulty } from './challenges.js';
import { type ColumnOption, type ListShape, readRows, tidy } from './lists.js';
import type { ChallengeModule } from './modules.js';

export type ChallengeColumn =
  | 'name'
  | 'category'
  | 'points'
  | 'difficulty'
  | 'description'
  | 'answers'
  | 'hints'
  | 'tags'
  | 'topics'
  | 'module'
  | 'credit'
  | 'solution';

const options: ColumnOption<ChallengeColumn>[] = [
  { value: 'name', label: 'Nombre', titles: ['nombre', 'titulo', 'reto', 'name', 'title'] },
  { value: 'category', label: 'Categoría', titles: ['categoria', 'area', 'category'] },
  { value: 'points', label: 'Puntos', titles: ['puntos', 'puntaje', 'valor', 'points', 'value', 'score'] },
  { value: 'difficulty', label: 'Dificultad', titles: ['dificultad', 'nivel', 'difficulty', 'level'] },
  {
    value: 'description',
    label: 'Enunciado',
    titles: ['enunciado', 'descripcion', 'pregunta', 'texto', 'description', 'question'],
  },
  {
    value: 'answers',
    label: 'Respuesta',
    titles: [
      'respuesta',
      'respuestas',
      'respuesta correcta',
      'bandera',
      'flag',
      'flags',
      'answer',
      'answers',
    ],
  },
  { value: 'hints', label: 'Pistas', titles: ['pista', 'pistas', 'ayuda', 'hint', 'hints'] },
  { value: 'tags', label: 'Etiquetas', titles: ['etiqueta', 'etiquetas', 'tag', 'tags'] },
  { value: 'topics', label: 'Temas', titles: ['tema', 'temas', 'topic', 'topics'] },
  { value: 'module', label: 'Módulo', titles: ['modulo', 'unidad', 'semana', 'module'] },
  { value: 'credit', label: 'Autor o fuente', titles: ['autor', 'autora', 'fuente', 'author', 'source'] },
  {
    value: 'solution',
    label: 'Solución',
    titles: ['solucion', 'explicacion', 'resolucion', 'solution', 'writeup'],
  },
];

/** Columnas de una lista de retos. Sin módulos, esa no se ofrece. */
export const challengeColumns = (modules: readonly ChallengeModule[]): ColumnOption<ChallengeColumn>[] =>
  options.filter(({ value }) => value !== 'module' || modules.length > 0);

const difficulties: [Difficulty, string[]][] = [
  ['easy', ['facil', 'baja', 'bajo', 'basico', 'basica', 'easy', '1']],
  ['medium', ['media', 'medio', 'intermedia', 'intermedio', 'medium', '2']],
  ['hard', ['dificil', 'alta', 'alto', 'avanzado', 'avanzada', 'hard', '3']],
];

export interface ChallengeListContext {
  modules: readonly ChallengeModule[];
  /** Los retos entran publicados o como borrador. */
  state: ChallengeState;
  /** Se aceptan respuestas con otras tildes o mayúsculas. */
  tolerant: boolean;
}

export interface ListedChallenge {
  /** Número de fila en la hoja, contando desde 1. */
  row: number;
  challenge: ChallengeInput;
  /** Celdas que no se entienden, por ejemplo unos puntos que no son un número. */
  problems: string[];
}

/** Varias respuestas o pistas en una celda: una por línea, o separadas con una barra vertical. */
const several = (text: string) => text.split(/[\n|]/).flatMap((part) => part.trim() || []);
/** Las etiquetas también se pueden separar con comas. */
const words = (text: string) => text.split(/[\n|,;]/).flatMap((part) => part.trim() || []);

/** `1.000`, `1,000`, `100` y `100,0` son números; `diez` no. */
function readPoints(text: string): number | null {
  if (/^\d{1,3}([.,]\d{3})+$/.test(text)) return Number(text.replace(/[.,]/g, ''));
  return /^\d+([.,]0+)?$/.test(text) ? Number.parseInt(text, 10) : null;
}

export function listChallenges(
  rows: string[][],
  shape: ListShape<ChallengeColumn>,
  { modules, state, tolerant }: ChallengeListContext,
): ListedChallenge[] {
  return readRows(rows, shape, (read, row): ListedChallenge => {
    const line = (column: ChallengeColumn) => read(column).replace(/\s+/g, ' ');
    const problems: string[] = [];
    const points = line('points') ? readPoints(line('points')) : 100;
    if (points === null) problems.push(`«${line('points')}» no es un número de puntos`);
    const level = line('difficulty');
    const difficulty = difficulties.find(([, texts]) => texts.includes(tidy(level)))?.[0];
    if (level && !difficulty) problems.push(`No se entiende la dificultad «${level}»`);
    const moduleName = line('module');
    const module = modules.find(({ name }) => tidy(name) === tidy(moduleName));
    if (moduleName && !module) problems.push(`No existe el módulo «${moduleName}»`);
    return {
      row,
      problems,
      challenge: {
        name: line('name'),
        category: line('category') || 'Varios',
        difficulty: difficulty ?? 'easy',
        description: read('description'),
        state,
        scoring: 'static',
        points: points ?? 0,
        minPoints: points ?? 0,
        decay: 20,
        maxAttempts: null,
        kind: 'question',
        siteId: null,
        connectionInfo: '',
        template: null,
        templateConfig: null,
        answers: several(read('answers')).map((value): AnswerRule => ({ kind: 'exact', value, tolerant })),
        hints: several(read('hints')).map((content) => ({ content, cost: 0 })),
        requires: [],
        moduleId: module?.id ?? null,
        solution: read('solution'),
        tags: words(read('tags')),
        topics: words(read('topics')),
        credit: line('credit'),
      },
    };
  });
}
