import { z } from 'zod';

export const idSchema = z.uuid('Identificador no válido');
export const dateSchema = z.iso.datetime({ offset: true, error: 'Escribe una fecha válida' });

/** Texto de una sola línea, sin espacios sobrantes ni caracteres de control. */
export const lineSchema = (min: number, max: number) =>
  z
    .string('Escribe un texto')
    .trim()
    .min(min, min === 1 ? 'Este dato es obligatorio' : `Escribe al menos ${min} caracteres`)
    .max(max, `Usa como máximo ${max} caracteres`)
    .regex(/^\P{Cc}*$/u, 'Quita los saltos de línea');

/** Texto largo con saltos de línea. */
export const textSchema = (max: number) =>
  z.string('Escribe un texto').trim().max(max, `Usa como máximo ${max} caracteres`);

export const pointsSchema = z
  .number('Escribe un número')
  .int('Usa un número entero')
  .min(0, 'No puede ser menor que 0')
  .max(100_000, 'Usa como máximo 100.000');

/** Forma de todos los errores de la API. */
export interface ApiErrorBody {
  statusCode: number;
  code: string;
  message: string;
  /** Mensaje de cada campo con error; la clave es su ruta, por ejemplo `event.name`. */
  fields?: Record<string, string>;
}

export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export const pageQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  search: z.string().trim().max(80).default(''),
});

interface Issue {
  message: string;
  path?: readonly (PropertyKey | { key: PropertyKey })[] | undefined;
}

/** Primer mensaje de cada campo con error; la clave es su ruta, por ejemplo `event.name`. */
export function fieldErrors(issues: readonly Issue[]): Record<string, string> {
  const fields: Record<string, string> = {};
  for (const { path = [], message } of issues) {
    const name = path.map((part) => String(typeof part === 'object' ? part.key : part)).join('.');
    fields[name] ??= message;
  }
  return fields;
}

/** Revisa un formulario antes de enviarlo, con las mismas reglas y mensajes que la API. */
export function formErrors(schema: z.ZodType, input: unknown): Record<string, string> {
  const result = schema.safeParse(input);
  return result.success ? {} : fieldErrors(result.error.issues);
}
