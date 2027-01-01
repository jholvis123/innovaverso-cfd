import { z } from 'zod';
import { idSchema, lineSchema, textSchema } from './common.js';

/** Un grupo de retos: una unidad, una semana o un tema del curso. */
export interface ChallengeModule {
  id: string;
  name: string;
  description: string;
  /** Divisiones que lo ven; `null` si lo ve todo el mundo. */
  divisionIds: string[] | null;
}

const maxModules = 40;

/** La lista completa, en orden: se crean los que no llevan `id` y se quitan los que faltan. */
export const modulesSchema = z.object({
  modules: z
    .array(
      z.object({
        id: idSchema.optional(),
        name: lineSchema(2, 60),
        description: textSchema(500),
        divisionIds: z.array(idSchema).max(40).nullable(),
      }),
    )
    .max(maxModules, `Usa como máximo ${maxModules} módulos`)
    .refine(
      (list) => new Set(list.map(({ name }) => name.toLowerCase())).size === list.length,
      'Hay módulos con el mismo nombre',
    ),
});
export type ModulesInput = z.input<typeof modulesSchema>;
