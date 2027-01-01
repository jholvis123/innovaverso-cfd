import { describe, expect, it } from 'vitest';
import {
  type CustomField,
  challengeColumns,
  checkFieldValues,
  countryOptions,
  customFieldsSchema,
  fieldText,
  formErrors,
  guessColumns,
  listChallenges,
  listPeople,
  mergeFieldValues,
  missingFields,
  newChallengesSchema,
  type PeopleListContext,
  personColumns,
} from '../dist/index.js';

const field = (changes: Partial<CustomField> = {}): CustomField => ({
  id: crypto.randomUUID(),
  label: 'Dato',
  hint: '',
  kind: 'text',
  options: [],
  required: false,
  editable: true,
  public: false,
  ...changes,
});

describe('datos propios', () => {
  const code = field({ label: 'Código', required: true });
  const shift = field({ label: 'Turno', kind: 'choice', options: ['Mañana', 'Tarde'] });
  const rules = field({ label: 'Acepto las reglas', kind: 'check', required: true });
  const country = field({ label: 'País', kind: 'country' });
  const fields = [code, shift, rules, country];

  it('revisa cada respuesta según el tipo de dato', () => {
    const input = { [code.id]: '  A-17 ', [shift.id]: 'Tarde', [rules.id]: 'si', [country.id]: 'BO' };
    expect(checkFieldValues(fields, { ...input, otro: 'sobra' })).toEqual({
      values: { ...input, [code.id]: 'A-17' },
      errors: {},
    });
    expect(
      checkFieldValues(fields, { [shift.id]: 'Noche', [rules.id]: 'no', [country.id]: 'Bolivia' }).errors,
    ).toEqual({
      [`details.${code.id}`]: 'Este dato es obligatorio',
      [`details.${shift.id}`]: 'Elige una opción de la lista',
      [`details.${rules.id}`]: 'Elige una opción de la lista',
      [`details.${country.id}`]: 'Elige una opción de la lista',
    });
    expect(checkFieldValues(fields, {}, { allowMissing: true }).errors).toEqual({});
  });

  it('sabe qué falta, también cuando una opción ya no existe', () => {
    const required = { ...shift, required: true };
    expect(missingFields([required], { [shift.id]: 'Tarde' })).toEqual([]);
    expect(missingFields([required], { [shift.id]: 'Noche' })).toEqual([required]);
    expect(missingFields([required], {})).toEqual([required]);
  });

  it('un dato que no es editable se escribe una sola vez', () => {
    const fixed = { ...code, editable: false };
    expect(mergeFieldValues([fixed, shift], {}, { [code.id]: 'A-1' })[code.id]).toBe('A-1');
    expect(
      mergeFieldValues([fixed, shift], { [code.id]: 'A-1' }, { [code.id]: 'B-2', [shift.id]: 'Tarde' }),
    ).toEqual({ [code.id]: 'A-1', [shift.id]: 'Tarde' });
  });

  it('se leen con su nombre', () => {
    expect(fieldText(country, 'BO')).toBe('Bolivia');
    expect(fieldText(rules, 'si')).toBe('Sí');
    expect(fieldText(rules, undefined)).toBe('No');
    expect(countryOptions().slice(0, 2)).toEqual([
      { code: 'AF', name: 'Afganistán' },
      { code: 'AL', name: 'Albania' },
    ]);
  });

  it('una lista de opciones necesita al menos dos, y los nombres no se repiten', () => {
    const { id: _, ...choice } = { ...shift, options: ['Mañana'] };
    expect(formErrors(customFieldsSchema, { person: [choice], team: [] })).toEqual({
      'person.0.options': 'Escribe al menos dos opciones',
    });
    const { id: __, ...text } = code;
    expect(
      formErrors(customFieldsSchema, { person: [text, { ...text, label: 'código' }], team: [] }),
    ).toEqual({ person: 'Hay dos datos con el mismo nombre' });
  });
});

describe('listas de personas', () => {
  const shift = field({ label: 'Turno', kind: 'choice', options: ['Mañana', 'Tarde'] });
  const context: PeopleListContext = {
    mode: 'teams',
    divisions: [
      { id: 'd1', name: '4.º A' },
      { id: 'd2', name: '4.º B' },
    ],
    fields: [shift],
  };
  const guess = (rows: string[][], own = context) => guessColumns(rows, personColumns(own));
  const read = (rows: string[][], own = context) => listPeople(rows, guess(rows, own), own);

  it('reconoce las columnas por su título, aunque la lista lleve un encabezado', () => {
    const rows = [
      ['Unidad Educativa San José'],
      [],
      ['N.º', 'NOMBRES', 'Apellidos', 'Curso', 'Equipo', 'TURNO', 'Observaciones'],
      ['1', 'Ana  María', ' Quispe Rojas', '4º a', 'Cóndores', 'manana', 'x'],
      ['', '', '', '', '', '', 'una nota suelta'],
      ['2', 'Luis', 'Mamani', '5.º', '', 'noche', ''],
    ];
    expect(guess(rows)).toEqual({
      columns: [null, 'name', 'surname', 'division', 'team', `field:${shift.id}`, null],
      firstRow: 3,
    });
    expect(read(rows)).toEqual([
      {
        row: 4,
        problems: [],
        person: {
          displayName: 'Ana María Quispe Rojas',
          team: 'Cóndores',
          divisionId: 'd1',
          details: { [shift.id]: 'Mañana' },
        },
      },
      {
        row: 6,
        problems: ['No existe la división «5.º»', '«noche» no vale para «Turno»'],
        person: { displayName: 'Luis Mamani' },
      },
    ]);
  });

  it('sin títulos, toma como nombre la primera columna con letras', () => {
    const rows = [
      ['1', 'Ana Quispe'],
      ['2', 'Luis Mamani'],
    ];
    expect(guess(rows)).toEqual({ columns: [null, 'name'], firstRow: 0 });
    expect(read(rows).map(({ row, person }) => [row, person.displayName])).toEqual([
      [1, 'Ana Quispe'],
      [2, 'Luis Mamani'],
    ]);
  });

  it('no ofrece equipos ni divisiones en un evento que no los usa', () => {
    const alone: PeopleListContext = { mode: 'individual', divisions: [], fields: [] };
    const rows = [
      ['Estudiante', 'Equipo', 'Curso', 'Usuario', 'Contraseña'],
      ['Ana', 'Cóndores', '4.º A', 'ana', 'clave larga'],
    ];
    expect(guess(rows, alone).columns).toEqual(['name', null, null, 'username', 'password']);
    expect(read(rows, alone)[0]!.person).toEqual({
      displayName: 'Ana',
      username: 'ana',
      password: 'clave larga',
    });
  });

  it('un dato propio se queda con la columna que lleva su nombre', () => {
    const course = field({ label: 'Curso' });
    expect(guess([['Nombre', 'Curso']], { ...context, fields: [course] }).columns).toEqual([
      'name',
      `field:${course.id}`,
    ]);
  });
});

describe('listas de retos', () => {
  const modules = [{ id: crypto.randomUUID(), name: 'Unidad 1', description: '', divisionIds: null }];
  const context = { modules, state: 'visible', tolerant: true } as const;
  const read = (rows: string[][]) =>
    listChallenges(rows, guessColumns(rows, challengeColumns(modules)), context);

  it('entiende una lista con títulos en español', () => {
    const [first, second] = read([
      ['Reto', 'Categoría', 'Puntos', 'Nivel', 'Enunciado', 'Respuesta', 'Pistas', 'Etiquetas', 'Unidad'],
      [
        'La capital',
        'Geografía',
        '1.000',
        'Fácil',
        'Primera línea\nSegunda línea',
        'La Paz | Sucre',
        'Está en los Andes\nEs muy alta',
        'mapas, Bolivia',
        'unidad 1',
      ],
      ['El río', '', 'diez', 'imposible', '', 'Beni', '', '', 'Unidad 9'],
    ]);
    expect(first).toMatchObject({
      row: 2,
      problems: [],
      challenge: {
        name: 'La capital',
        category: 'Geografía',
        difficulty: 'easy',
        points: 1000,
        minPoints: 1000,
        description: 'Primera línea\nSegunda línea',
        answers: [
          { kind: 'exact', value: 'La Paz', tolerant: true },
          { kind: 'exact', value: 'Sucre', tolerant: true },
        ],
        hints: [
          { content: 'Está en los Andes', cost: 0 },
          { content: 'Es muy alta', cost: 0 },
        ],
        tags: ['mapas', 'Bolivia'],
        moduleId: modules[0]!.id,
      },
    });
    expect(formErrors(newChallengesSchema, { challenges: [first!.challenge] })).toEqual({});
    expect(second).toMatchObject({
      problems: [
        '«diez» no es un número de puntos',
        'No se entiende la dificultad «imposible»',
        'No existe el módulo «Unidad 9»',
      ],
      challenge: { category: 'Varios' },
    });
  });

  it('entiende las columnas en inglés que exportan otras plataformas', () => {
    const [challenge] = read([
      ['name', 'category', 'value', 'description', 'flags', 'tags', 'hints'],
      ['Warmup', 'crypto', '50', 'Decode it', 'flag{x}', 'easy,rot13', ''],
    ]);
    expect(challenge!.challenge).toMatchObject({
      name: 'Warmup',
      points: 50,
      answers: [{ value: 'flag{x}' }],
      hints: [],
      tags: ['easy', 'rot13'],
    });
  });
});
