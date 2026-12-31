import { type AnswerRule, normalizeText } from '@innovaverso/contracts';
import { RE2JS } from 're2js';

/** Compara una respuesta con una de las aceptadas. */
export function matches(rule: AnswerRule, answer: string): boolean {
  if (rule.kind === 'exact')
    return rule.tolerant
      ? normalizeText(answer) === normalizeText(rule.value)
      : answer.normalize('NFC') === rule.value.normalize('NFC');
  return compile(rule).matches(rule.tolerant ? normalizeText(answer) : answer);
}

/** Sería correcta si se aceptaran tildes y mayúsculas distintas. */
export const isNearMiss = (rule: AnswerRule, answer: string): boolean =>
  rule.kind === 'exact' &&
  !rule.tolerant &&
  !matches(rule, answer) &&
  matches({ ...rule, tolerant: true }, answer);

/** Mensaje de error de un patrón mal escrito, o `null` si funciona. */
export function patternProblem(rule: AnswerRule): string | null {
  if (rule.kind !== 'pattern') return null;
  try {
    compile(rule);
    return null;
  } catch {
    return 'El patrón no se entiende. Revisa paréntesis, corchetes y barras.';
  }
}

/**
 * RE2 evalúa los patrones en tiempo lineal: ni un patrón mal escrito ni una respuesta preparada a
 * propósito pueden dejar ocupado el servidor, como sí pasa con las expresiones regulares de JavaScript.
 */
const compile = (rule: AnswerRule) =>
  rule.tolerant
    ? // Se quitan las tildes, pero no se pasa a minúsculas: en un patrón, `\D` y `\d` son lo contrario.
      RE2JS.compile(rule.value.normalize('NFD').replace(/\p{M}/gu, ''), RE2JS.CASE_INSENSITIVE)
    : RE2JS.compile(rule.value);
