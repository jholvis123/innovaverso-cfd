import type { NewPersonInput } from './admin.js';
import type { Division, EventMode } from './events.js';
import { CHECKED, type CustomField, countryOptions, type FieldValues } from './fields.js';
import { normalizeText } from './text.js';

/*
 * Listas que llegan de una hoja de cálculo: un archivo de Excel, un CSV o celdas copiadas. La API las
 * convierte en filas de texto y aquí se decide qué es cada columna. La web usa este código para mostrar
 * cómo queda la lista antes de crear nada.
 */

/** Una de las cosas que puede ser una columna. */
export interface ColumnOption<C extends string = string> {
  value: C;
  label: string;
  /** Títulos con los que se reconoce, sin tildes ni signos. */
  titles: string[];
}

export interface ListShape<C extends string = string> {
  /** Qué es cada columna; `null` si no se usa. */
  columns: (C | null)[];
  /** Primera fila con datos, contando desde 0: antes van los títulos. */
  firstRow: number;
}

/** Texto sin tildes, signos ni diferencias de mayúsculas, para comparar lo que se escribe a mano. */
export const tidy = (text: string): string =>
  normalizeText(text)
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

/**
 * Propone qué es cada columna. Busca la fila de títulos entre las primeras, porque muchas listas llevan
 * encima el nombre del colegio o del curso. Sin títulos, la primera columna con letras es lo primero que
 * se puede elegir: el nombre.
 */
export function guessColumns<C extends string>(rows: string[][], options: ColumnOption<C>[]): ListShape<C> {
  const width = Math.max(0, ...rows.map((row) => row.length));
  const read = (row: string[]) => {
    const used = new Set<C>();
    return Array.from({ length: width }, (_, index): C | null => {
      const title = tidy(row[index] ?? '');
      const found = options.find(({ value, titles }) => !used.has(value) && titles.includes(title));
      if (!title || !found) return null;
      used.add(found.value);
      return found.value;
    });
  };
  const known = (columns: (C | null)[]) => columns.filter((column) => column !== null).length;
  let best: ListShape<C> = { columns: read([]), firstRow: 0 };
  for (const [index, row] of rows.slice(0, 10).entries()) {
    const columns = read(row);
    if (known(columns) > known(best.columns)) best = { columns, firstRow: index + 1 };
  }
  if (known(best.columns) === 0) {
    const letters = (rows[0] ?? []).findIndex((cell) => /\p{L}{2}/u.test(cell));
    if (letters >= 0) best.columns[letters] = options[0]!.value;
  }
  return best;
}

/** Recorre las filas con datos. Las que no traen nada en las columnas elegidas se saltan. */
export function readRows<C extends string, T>(
  rows: string[][],
  { columns, firstRow }: ListShape<C>,
  convert: (read: (column: C) => string, row: number) => T,
): T[] {
  return rows.flatMap((cells, index) => {
    if (index < firstRow) return [];
    const read = (column: C) => (cells[columns.indexOf(column)] ?? '').trim();
    if (columns.every((column) => column === null || !read(column))) return [];
    return [convert(read, index + 1)];
  });
}

// Personas

/** `field:` va seguido del identificador de un dato propio. */
export type PersonColumn =
  'name' | 'surname' | 'username' | 'password' | 'team' | 'division' | `field:${string}`;

export interface PeopleListContext {
  mode: EventMode;
  divisions: readonly Division[];
  fields: readonly CustomField[];
}

const personOptions: ColumnOption<PersonColumn>[] = [
  {
    value: 'name',
    label: 'Nombre',
    titles: [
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
  },
  { value: 'surname', label: 'Apellidos', titles: ['apellido', 'apellidos', 'last name', 'surname'] },
  {
    value: 'username',
    label: 'Usuario',
    titles: ['usuario', 'user', 'username', 'login', 'cuenta'],
  },
  { value: 'password', label: 'Contraseña', titles: ['contrasena', 'clave', 'password'] },
  { value: 'team', label: 'Equipo', titles: ['equipo', 'grupo', 'team'] },
  {
    value: 'division',
    label: 'División',
    titles: ['division', 'curso', 'area', 'nivel', 'categoria', 'paralelo', 'grado'],
  },
];

/** Columnas que tienen sentido en este evento, en el orden en que se ofrecen. */
export function personColumns(context: PeopleListContext): ColumnOption<PersonColumn>[] {
  const own = context.fields.map(({ id, label }) => ({
    value: `field:${id}` as const,
    label,
    titles: [tidy(label)],
  }));
  const taken = new Set(own.flatMap(({ titles }) => titles));
  return [
    ...personOptions
      .filter(
        ({ value }) =>
          (value !== 'team' || context.mode === 'teams') &&
          (value !== 'division' || context.divisions.length > 0),
      )
      // Si la organización creó un dato llamado «Curso», esa columna es suya.
      .map((option) => ({ ...option, titles: option.titles.filter((title) => !taken.has(title)) })),
    ...own,
  ];
}

export interface ListedPerson {
  /** Número de fila en la hoja, contando desde 1. */
  row: number;
  person: NewPersonInput;
  /** Celdas que no se entienden, por ejemplo una división que no existe. */
  problems: string[];
}

export function listPeople(
  rows: string[][],
  shape: ListShape<PersonColumn>,
  context: PeopleListContext,
): ListedPerson[] {
  return readRows(rows, shape, (readCell, row): ListedPerson => {
    const read = (column: PersonColumn) => readCell(column).replace(/\s+/g, ' ');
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
    return {
      row,
      problems,
      person: {
        displayName: [read('name'), read('surname')].filter(Boolean).join(' '),
        ...(username && { username }),
        ...(password && { password }),
        ...(team && { team }),
        ...(found && { divisionId: found.id }),
        ...(Object.keys(details).length > 0 && { details }),
      },
    };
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
