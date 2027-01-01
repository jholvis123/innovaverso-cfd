import type { ChallengeModule } from '@innovaverso/contracts';
import { and, asc, eq, inArray } from 'drizzle-orm';
import type { OrgContext } from '../core/context.js';
import type { Tx } from '../core/database.js';
import { badField, conflict } from '../core/errors.js';
import { challenges, moduleDivisions, modules } from '../database/schema.js';

/** Módulos de un evento, en su orden. */
export async function listModules(tx: Tx, eventId: string): Promise<ChallengeModule[]> {
  const rows = await tx
    .select()
    .from(modules)
    .where(eq(modules.eventId, eventId))
    .orderBy(asc(modules.position));
  if (rows.length === 0) return [];
  const links = await tx.select().from(moduleDivisions).where(eq(moduleDivisions.eventId, eventId));
  return rows.map(({ id, name, description, restricted }) => ({
    id,
    name,
    description,
    divisionIds: restricted
      ? links.filter((link) => link.moduleId === id).map((link) => link.divisionId)
      : null,
  }));
}

type ModuleValues = Omit<ChallengeModule, 'id'> & { id?: string | undefined };

/** Guarda la lista completa. Los retos de un módulo que se quita siguen ahí, sin módulo. */
export async function saveModules(tx: Tx, ctx: OrgContext, list: ModuleValues[]): Promise<void> {
  const event = { orgId: ctx.org.id, eventId: ctx.event.id };
  const known = new Set((await listModules(tx, event.eventId)).map((module) => module.id));
  const kept = new Set(list.map((module) => module.id));
  const removed = [...known].filter((id) => !kept.has(id));
  if (removed.length > 0) {
    await tx.update(challenges).set({ moduleId: null }).where(inArray(challenges.moduleId, removed));
    await tx.delete(modules).where(inArray(modules.id, removed));
  }
  for (const [position, { id, name, description, divisionIds }] of list.entries()) {
    if (id && !known.has(id))
      throw conflict('module_gone', 'Uno de esos módulos ya no existe. Recarga la página.');
    if (divisionIds?.some((division) => !ctx.divisions.some((known) => known.id === division)))
      throw badField(`modules.${position}.divisionIds`, 'Una de esas divisiones ya no existe');
    const values = { name, description, position, restricted: divisionIds !== null };
    const [row] = id
      ? await tx.update(modules).set(values).where(eq(modules.id, id)).returning({ id: modules.id })
      : await tx
          .insert(modules)
          .values({ ...event, ...values })
          .returning({ id: modules.id });
    const moduleId = row!.id;
    await tx.delete(moduleDivisions).where(eq(moduleDivisions.moduleId, moduleId));
    const chosen = [...new Set(divisionIds)];
    if (chosen.length > 0)
      await tx
        .insert(moduleDivisions)
        .values(chosen.map((divisionId) => ({ ...event, moduleId, divisionId })));
  }
}

export async function checkModule(tx: Tx, ctx: OrgContext, id: string | null | undefined): Promise<void> {
  if (!id) return;
  const found = await tx.$count(modules, and(eq(modules.id, id), eq(modules.eventId, ctx.event.id)));
  if (found === 0) throw badField('moduleId', 'Ese módulo ya no existe. Elige otro');
}
