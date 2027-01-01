import { formatNumber } from '@innovaverso/contracts';

/** Algo que quien subió la lista puede corregir leyendo el mensaje. */
export class ListProblem extends Error {}

export const maxRows = 5000;
export const maxColumns = 60;
export const tooManyRows = () =>
  new ListProblem(`La lista tiene más de ${formatNumber(maxRows)} filas. Divídela en varias.`);
