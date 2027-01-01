import type { FieldValues } from '@innovaverso/contracts';
import { eq } from 'drizzle-orm';
import type { OrgContext, TeamRow } from '../core/context.js';
import type { Tx } from '../core/database.js';
import { ApiError, badField, isDuplicate } from '../core/errors.js';
import { newCode } from '../core/secrets.js';
import { teams } from '../database/schema.js';

interface NewTeam {
  name: string;
  divisionId?: string | null | undefined;
  details?: FieldValues;
}

export interface NewTeamOptions {
  /** Campo del formulario que lleva el nombre: ahí va el error si ya está en uso. */
  nameField?: string;
  /** La organización puede dejar la división para después; quien se inscribe, no. */
  needsDivision?: boolean;
}

/** Crea un equipo en el evento actual. */
export async function createTeam(
  tx: Tx,
  ctx: OrgContext,
  { name, divisionId, details = {} }: NewTeam,
  { nameField = 'name', needsDivision = true }: NewTeamOptions = {},
): Promise<TeamRow> {
  if (needsDivision && ctx.divisions.length > 0 && !divisionId)
    throw badField('divisionId', 'Elige una división');
  checkDivision(ctx, divisionId);
  const [team] = await withUniqueName(nameField, () =>
    tx
      .insert(teams)
      .values({ orgId: ctx.org.id, eventId: ctx.event.id, name, divisionId, details, joinCode: newCode() })
      .returning(),
  );
  return team!;
}

export async function renameTeam(tx: Tx, id: string, name: string, nameField = 'name'): Promise<void> {
  await withUniqueName(nameField, () => tx.update(teams).set({ name }).where(eq(teams.id, id)));
}

export function checkDivision(ctx: OrgContext, id: string | null | undefined, field = 'divisionId'): void {
  if (id && !ctx.divisions.some((division) => division.id === id))
    throw badField(field, 'Esa división ya no existe. Elige otra');
}

async function withUniqueName<T>(nameField: string, work: () => PromiseLike<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (!isDuplicate(error, 'teams_unique_name')) throw error;
    const message = 'Ese nombre ya está en uso en este evento. Elige otro.';
    throw new ApiError(409, 'name_taken', message, { [nameField]: message });
  }
}
