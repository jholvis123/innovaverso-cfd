import { and, eq } from 'drizzle-orm';
import { teams } from '../database/schema.js';

/** Aparece en el marcador: ni oculto ni sancionado. */
export const isRanked = and(eq(teams.hidden, false), eq(teams.banned, false))!;
