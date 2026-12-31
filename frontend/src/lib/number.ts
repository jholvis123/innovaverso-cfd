/** Número escrito en un campo. Vacío o a medias da `NaN`, que los esquemas rechazan con su mensaje. */
export const toNumber = (text: string): number => (text.trim() === '' ? Number.NaN : Number(text));
