import { z } from 'zod';
import { idSchema, lineSchema, textSchema } from './common.js';

/*
 * Datos que cada organización pide además del nombre: el curso, el código de estudiante, el área… Hay
 * una lista para las personas y otra para los equipos.
 */

export const FIELD_KINDS = ['text', 'choice', 'check', 'country'] as const;
export type FieldKind = (typeof FIELD_KINDS)[number];
export const fieldKindLabels: Record<FieldKind, string> = {
  text: 'Texto corto',
  choice: 'Lista de opciones',
  check: 'Casilla para marcar',
  country: 'País',
};

export interface CustomField {
  id: string;
  label: string;
  hint: string;
  kind: FieldKind;
  options: string[];
  required: boolean;
  /** Quien lo escribió puede cambiarlo después de inscribirse. */
  editable: boolean;
  /** Lo ven los demás participantes. */
  public: boolean;
}

export interface CustomFields {
  person: CustomField[];
  team: CustomField[];
}

/** Lo que contestó alguien, por identificador del dato. Una casilla marcada vale `si`. */
export type FieldValues = Record<string, string>;
export const CHECKED = 'si';

const maxText = 200;
export const fieldValuesSchema = z.record(
  idSchema,
  z.string().max(maxText, `Usa como máximo ${maxText} caracteres`),
);

const differentTexts = (list: string[]) =>
  new Set(list.map((text) => text.toLowerCase())).size === list.length;

const fieldSchema = z
  .object({
    id: idSchema.optional(),
    label: lineSchema(1, 60),
    hint: textSchema(200),
    kind: z.enum(FIELD_KINDS),
    options: z.array(lineSchema(1, 60)).max(100, 'Usa como máximo 100 opciones'),
    required: z.boolean(),
    editable: z.boolean(),
    public: z.boolean(),
  })
  .refine((field) => field.kind !== 'choice' || field.options.length >= 2, {
    path: ['options'],
    error: 'Escribe al menos dos opciones',
  })
  .refine((field) => differentTexts(field.options), { path: ['options'], error: 'Hay opciones repetidas' });

const fieldListSchema = z
  .array(fieldSchema)
  .max(15, 'Pide como máximo 15 datos')
  .refine((list) => differentTexts(list.map(({ label }) => label)), 'Hay dos datos con el mismo nombre');

/** Se conservan los que ya existen (con `id`), se crean los nuevos y se quitan los que faltan. */
export const customFieldsSchema = z.object({ person: fieldListSchema, team: fieldListSchema });
export type CustomFieldsInput = z.input<typeof customFieldsSchema>;

/**
 * Revisa lo que contestó alguien. Devuelve los valores limpios y un mensaje por cada dato con error;
 * la clave es `details.` y su identificador.
 */
export function checkFieldValues(
  fields: readonly CustomField[],
  input: FieldValues,
  { allowMissing = false } = {},
): { values: FieldValues; errors: Record<string, string> } {
  const values: FieldValues = {};
  const errors: Record<string, string> = {};
  for (const field of fields) {
    const value = (input[field.id] ?? '').trim();
    const problem = value ? invalidValue(field, value) : field.required && !allowMissing && missing(field);
    if (problem) errors[`details.${field.id}`] = problem;
    else if (value) values[field.id] = value;
  }
  return { values, errors };
}

const missing = ({ kind }: CustomField) =>
  kind === 'check'
    ? 'Tienes que marcar esta casilla'
    : kind === 'text'
      ? 'Este dato es obligatorio'
      : 'Elige una opción';

function invalidValue({ kind, options }: CustomField, value: string): string | false {
  if (kind === 'text')
    return value.length > maxText
      ? `Usa como máximo ${maxText} caracteres`
      : /\p{Cc}/u.test(value) && 'Quita los saltos de línea';
  const allowed =
    kind === 'choice' ? options.includes(value) : kind === 'check' ? value === CHECKED : isCountry(value);
  return !allowed && 'Elige una opción de la lista';
}

/** Lo contestó y todavía vale: una opción que se quitó de la lista ya no cuenta. */
export function isAnswered(field: CustomField, values: FieldValues): boolean {
  const value = values[field.id];
  return !!value && !invalidValue(field, value);
}

/** Datos obligatorios que le faltan. */
export const missingFields = (fields: readonly CustomField[], values: FieldValues): CustomField[] =>
  fields.filter((field) => field.required && !isAnswered(field, values));

/** Lo que la propia persona escribe sobre lo que ya había. Un dato que no es editable se queda como estaba. */
export const mergeFieldValues = (
  fields: readonly CustomField[],
  saved: FieldValues,
  input: FieldValues,
): FieldValues =>
  Object.fromEntries(
    fields.map((field) => [
      field.id,
      (!field.editable && isAnswered(field, saved) ? saved : { ...saved, ...input })[field.id] ?? '',
    ]),
  );

/** Un dato como se lee: el país con su nombre y la casilla como sí o no. */
export function fieldText({ kind }: Pick<CustomField, 'kind'>, value: string | undefined): string {
  if (kind === 'check') return value === CHECKED ? 'Sí' : 'No';
  if (!value) return '';
  return kind === 'country' ? countryName(value) : value;
}

/** Códigos ISO 3166-1. El nombre lo pone el navegador, en el idioma que haga falta. */
const COUNTRIES =
  'AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW'.split(
    ' ',
  );
const isCountry = (code: string) => COUNTRIES.includes(code);

const countryNames = new Intl.DisplayNames('es', { type: 'region' });
export const countryName = (code: string): string => countryNames.of(code) ?? code;

/** Países por orden alfabético, para una lista. */
export const countryOptions = (): { code: string; name: string }[] =>
  COUNTRIES.map((code) => ({ code, name: countryName(code) })).sort((a, b) =>
    a.name.localeCompare(b.name, 'es'),
  );
