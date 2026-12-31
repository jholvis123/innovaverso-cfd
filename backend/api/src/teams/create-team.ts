import type { OrgContext, TeamRow } from '../core/context.js';
import type { Tx } from '../core/database.js';
import { ApiError, badField, isDuplicate } from '../core/errors.js';
import { newCode } from '../core/secrets.js';
import { teams } from '../database/schema.js';

/** Crea un equipo en el evento actual. `nameField` indica qué campo del formulario lleva el nombre. */
export async function createTeam(
  tx: Tx,
  ctx: OrgContext,
  input: { name: string; divisionId?: string | undefined },
  nameField = 'name',
): Promise<TeamRow> {
  if (ctx.divisions.length > 0 && !input.divisionId) throw badField('divisionId', 'Elige una división');
  if (input.divisionId && !ctx.divisions.some((division) => division.id === input.divisionId))
    throw badField('divisionId', 'Esa división ya no existe. Elige otra');
  try {
    const [team] = await tx
      .insert(teams)
      .values({
        orgId: ctx.org.id,
        eventId: ctx.event.id,
        name: input.name,
        divisionId: input.divisionId,
        joinCode: newCode(),
      })
      .returning();
    return team!;
  } catch (error) {
    if (!isDuplicate(error, 'teams_unique_name')) throw error;
    const message = 'Ese nombre ya está en uso en este evento. Elige otro.';
    throw new ApiError(409, 'name_taken', message, { [nameField]: message });
  }
}
