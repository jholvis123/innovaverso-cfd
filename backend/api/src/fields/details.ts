import {
  type CustomField,
  checkFieldValues,
  type Fact,
  type FieldValues,
  fieldText,
} from '@innovaverso/contracts';
import { ApiError } from '../core/errors.js';

/**
 * Lo que alguien contestó en los datos propios de la organización, ya revisado. Un error lleva la ruta
 * `details.` y el identificador del dato; `prefix` va delante cuando llega dentro de una lista.
 */
export function readDetails(
  fields: readonly CustomField[],
  input: FieldValues = {},
  { allowMissing = false, prefix = '' } = {},
): FieldValues {
  const { values, errors } = checkFieldValues(fields, input, { allowMissing });
  const messages = Object.values(errors);
  if (messages.length === 0) return values;
  throw new ApiError(
    400,
    'invalid',
    messages.length === 1 ? messages[0]! : `Hay ${messages.length} datos por corregir.`,
    Object.fromEntries(Object.entries(errors).map(([path, message]) => [prefix + path, message])),
  );
}

/** Los datos que ven los demás participantes. */
export const publicFacts = (fields: readonly CustomField[], values: FieldValues): Fact[] =>
  fields
    .filter((field) => field.public && values[field.id])
    .map((field) => ({ label: field.label, value: fieldText(field, values[field.id]) }));
