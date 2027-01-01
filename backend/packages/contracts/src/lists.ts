import type { NewPersonInput } from './admin.js';
import type { Division, EventMode } from './events.js';
import { CHECKED, type CustomField, countryOptions, type FieldValues } from './fields.js';
import { normalizeText } from './text.js';

/*
 * Listas de personas que llegan de una hoja de cálculo: un archivo de Excel, un CSV o celdas copiadas.
 * La API las convierte en filas de texto y aquí se decide qué es cada columna. La web usa este código
 * para mostrar cómo queda la lista antes de crear las cuentas.
 */

/** Lo que puede ser una columna; `field:` va seguido del identificador de un dato propio. */
export type ListColumn =
  'ignore' | 'name' | 'surname' | 'username' | 'password' | 'team' | 'division' | `field:${string}`;

export interface ListContext {
  mode: EventMode;
  divisions: readonly Division[];
  fields: readonly CustomField[];
}

const labels: [ListColumn, string][] = [
  ['ignore', 'No usar'],
  ['name', 'Nombre'],
  ['surname', 'Apellidos'],
  ['username', 'Usuario'],
  ['password', 'Contraseña'],
  ['team', 'Equipo'],
  ['division', 'División'],
];

/** Títulos que suelen llevar las listas, sin tildes ni signos. */
const titles: [ListColumn, string[]][] = [
  [
    'name',
    [
      'nombre',
      'nombres',
      'nombre completo',
      'nombre y apellido',
      'nombre y apellidos',
      'nombres y apellidos',
      'apellidos y nombres',
      'estudiante',
      'alumno',
      'participante',
      'persona',
      'name',
      'full name',
    ],
  ],
  ['surname', ['apellido', 'apellidos', 'last name', 'surname']],
  ['username', ['usuario', 'user', 'username', 'login', 'cuenta']],
  ['password', ['contrasena', 'clave', 'password']],
  ['team', ['equipo', 'grupo', 'team']],
  ['division', ['division', 'curso', 'area', 'nivel', 'categoria', 'paralelo', 'grado']],
];

const tidy = (text: string) =>
  normalizeText(text)
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

/** Columnas que tienen sentido en este evento, en el orden en que se ofrecen. */
export function availableColumns(context: ListContext): { value: ListColumn; label: string }[] {
  const base = labels.filter(
    ([value]) =>
      (value !== 'team' || context.mode === 'teams') &&
      (value !== 'division' || context.divisions.length > 0),
  );
  return [
    ...base.map(([value, label]) => ({ value, label })),
    ...context.fields.map(({ id, label }) => ({ value: `field:${id}` as const, label })),
  ];
}

export interface ListShape {
  columns: ListColumn[];
  /** Primera fila con una persona, contando desde 0: antes van los títulos. */
  firstRow: number;
}

/**
 * Propone qué es cada columna. Busca la fila de títulos entre las primeras, porque muchas listas llevan
 * encima el nombre del colegio o del curso. Sin títulos, la primera columna con letras es el nombre.
 */
export function guessColumns(rows: string[][], context: ListContext): ListShape {
  const width = Math.max(0, ...rows.map((row) => row.length));
  const allowed = new Set(availableColumns(context).map(({ value }) => value));
  const read = (row: string[]) => {
    const used = new Set<ListColumn>(['ignore']);
    return Array.from({ length: width }, (_, index): ListColumn => {
      const title = tidy(row[index] ?? '');
      const field = title && context.fields.find(({ label }) => tidy(label) === title);
      const column = field
        ? (`field:${field.id}` as const)
        : titles.find(([value, words]) => allowed.has(value) && words.includes(title))?.[0];
      if (!column || used.has(column)) return 'ignore';
      used.add(column);
      return column;
    });
  };
  const known = (columns: ListColumn[]) => columns.filter((column) => column !== 'ignore').length;
  let best: ListShape = { columns: read([]), firstRow: 0 };
  for (const [index, row] of rows.slice(0, 10).entries()) {
    const columns = read(row);
    if (known(columns) > known(best.columns)) best = { columns, firstRow: index + 1 };
  }
  if (known(best.columns) === 0) {
    const letters = (rows[0] ?? []).findIndex((cell) => /\p{L}{2}/u.test(cell));
    if (letters >= 0) best.columns[letters] = 'name';
  }
  return best;
}

export interface ListedPerson {
  /** Número de fila en la hoja, contando desde 1. */
  row: number;
  person: NewPersonInput;
  /** Celdas que no se entienden, por ejemplo una división que no existe. */
  problems: string[];
}

/** Convierte las filas en personas. Las que no traen nada en las columnas elegidas se saltan. */
export function listPeople(
  rows: string[][],
  { columns, firstRow }: ListShape,
  context: ListContext,
): ListedPerson[] {
  return rows.flatMap((cells, index): ListedPerson[] => {
    if (index < firstRow) return [];
    const read = (column: ListColumn) => (cells[columns.indexOf(column)] ?? '').trim().replace(/\s+/g, ' ');
    if (columns.every((column) => column === 'ignore' || !read(column))) return [];

    const problems: string[] = [];
    const division = read('division');
    const found = context.divisions.find(({ name }) => tidy(name) === tidy(division));
    if (division && !found) problems.push(`No existe la división «${division}»`);
    const details: FieldValues = {};
    for (const field of context.fields) {
      const text = read(`field:${field.id}`);
      const value = text && fieldValue(field, text);
      if (value === null) problems.push(`«${text}» no vale para «${field.label}»`);
      else if (value) details[field.id] = value;
    }
    const [username, password, team] = [read('username'), read('password'), read('team')];
    return [
      {
        row: index + 1,
        problems,
        person: {
          displayName: [read('name'), read('surname')].filter(Boolean).join(' '),
          ...(username && { username }),
          ...(password && { password }),
          ...(team && { team }),
          ...(found && { divisionId: found.id }),
          ...(Object.keys(details).length > 0 && { details }),
        },
      },
    ];
  });
}

/** Lo escrito en una celda, tal como se guarda ese dato; `null` si no es ninguna de sus opciones. */
function fieldValue({ kind, options }: CustomField, text: string): string | null {
  const same = (option: string) => tidy(option) === tidy(text);
  switch (kind) {
    case 'text':
      return text;
    case 'choice':
      return options.find(same) ?? null;
    case 'check':
      if (['si', 'x', '1', 'true', 'verdadero'].some(same)) return CHECKED;
      return ['no', '0', 'false', 'falso'].some(same) ? '' : null;
    case 'country':
      return countryOptions().find(({ code, name }) => same(code) || same(name))?.code ?? null;
  }
}
