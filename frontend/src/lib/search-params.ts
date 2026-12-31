/** Parámetros de una dirección, sin los vacíos: `{ buscar: 'ana', pagina: 2 }` → `?buscar=ana&pagina=2`. */
export function toQuery(params: Record<string, string | number | undefined>): string {
  const filled = Object.entries(params).filter(([, value]) => value !== undefined && value !== '');
  const text = new URLSearchParams(filled.map(([name, value]) => [name, String(value)])).toString();
  return text && `?${text}`;
}

export type PageParams<T extends string> = Promise<Partial<Record<T, string | string[]>>>;

/** Un parámetro repetido llega como lista: vale el primero. */
export const first = (value: string | string[] | undefined): string =>
  (Array.isArray(value) ? value[0] : value) ?? '';
