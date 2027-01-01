import { and, eq, isNull, lte, or, type SQL, sql } from 'drizzle-orm';
import { type OrgContext, staff } from '../core/context.js';
import { challenges, moduleDivisions, modules } from '../database/schema.js';
import type { Snapshot } from '../scoreboard/scoreboard.service.js';

/** Publicado y, si tenía una hora programada, esa hora ya llegó. */
export const isPublished = and(
  eq(challenges.state, 'visible'),
  or(isNull(challenges.publishAt), lte(challenges.publishAt, sql`now()`)),
)!;

/** Un módulo puede ser solo para algunas divisiones. */
const isForDivision = (divisionId: string | null): SQL => sql`(${challenges.moduleId} is null or exists (
  select 1 from ${modules}
  left join ${moduleDivisions}
    on ${moduleDivisions.moduleId} = ${modules.id} and ${moduleDivisions.divisionId} = ${divisionId}::uuid
  where ${modules.id} = ${challenges.moduleId}
    and (not ${modules.restricted} or ${moduleDivisions.divisionId} is not null)))`;

const divisionOf = (ctx: OrgContext): string | null => ctx.participant?.team?.divisionId ?? null;

/** Condición de los retos que puede abrir quien pregunta. Quien organiza los abre todos. */
export const canOpen = (ctx: OrgContext): SQL | undefined =>
  staff(ctx) ? undefined : and(isPublished, isForDivision(divisionOf(ctx)));

/** ¿Ese módulo es para los equipos de esta división? */
const isOpenTo = (divisionIds: string[] | null, divisionId: string | null): boolean =>
  !divisionIds || (divisionId !== null && divisionIds.includes(divisionId));

type Part = Pick<Snapshot, 'list' | 'modules' | 'upcoming'>;

/** Lo que ve un equipo del cálculo compartido: lo que no tiene módulo y los módulos de su división. */
export function partFor({ list, modules, upcoming }: Part, divisionId: string | null): Part {
  const open = modules.filter((module) => isOpenTo(module.divisionIds, divisionId));
  const ids = new Set(open.map((module) => module.id));
  const isOpen = ({ moduleId }: { moduleId: string | null }) => moduleId === null || ids.has(moduleId);
  return { list: list.filter(isOpen), modules: open, upcoming: upcoming.filter(isOpen) };
}

export const partSeenBy = (ctx: OrgContext, snapshot: Snapshot): Part =>
  staff(ctx) ? snapshot : partFor(snapshot, divisionOf(ctx));

/** Cuántos equipos del marcador pueden ver los retos de un módulo. */
export function audienceOf({ teams, modules }: Snapshot, moduleId: string | null): number {
  const divisionIds = modules.find((module) => module.id === moduleId)?.divisionIds ?? null;
  return teams.filter((team) => isOpenTo(divisionIds, team.divisionId)).length;
}
