import type { ChallengeModule, Division } from '@innovaverso/contracts';

/** Divisiones que ven un módulo, con palabras. */
export function audienceText({ divisionIds }: ChallengeModule, divisions: readonly Division[]): string {
  if (!divisionIds) return 'todos';
  const names = divisions.filter(({ id }) => divisionIds.includes(id)).map(({ name }) => name);
  return names.length > 0 ? new Intl.ListFormat('es').format(names) : 'nadie';
}

/** Módulos para elegir en un formulario, con quién los ve si no son para todos. */
export const moduleOptions = (
  modules: ChallengeModule[],
  divisions: readonly Division[],
): [value: string, label: string][] => [
  ['', 'Sin módulo: lo ve todo el mundo'],
  ...modules.map((module): [string, string] => [module.id, `${module.name}${noteOf(module, divisions)}`]),
];

function noteOf(module: ChallengeModule, divisions: readonly Division[]): string {
  if (!module.divisionIds) return '';
  const text = audienceText(module, divisions);
  return text === 'nadie' ? ' (no lo ve nadie)' : ` (solo ${text})`;
}
