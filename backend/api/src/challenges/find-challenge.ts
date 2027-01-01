import { type ChallengeDetail, eventPhase } from '@innovaverso/contracts';
import { and, asc, eq } from 'drizzle-orm';
import { forMode, isIncomplete, type OrgContext, staff, type TeamRow } from '../core/context.js';
import type { Tx } from '../core/database.js';
import { forbidden, notFound } from '../core/errors.js';
import { challengeRequirements, challenges, sites, solves } from '../database/schema.js';
import { requireStarted } from '../events/event-view.js';
import type { WebChallenge } from '../web-copies/web-copies.service.js';
import { canOpen } from './visibility.js';

export type Requirement = ChallengeDetail['requires'][number];

/** El reto, si quien pregunta puede abrirlo. Todo lo que hace un participante con un reto pasa por aquí. */
export async function findChallenge(tx: Tx, ctx: OrgContext, id: string): Promise<WebChallenge> {
  if (!staff(ctx)) requireStarted(ctx);
  const [row] = await tx
    .select({ challenge: challenges, site: sites })
    .from(challenges)
    .leftJoin(sites, eq(sites.id, challenges.siteId))
    .where(and(eq(challenges.id, id), eq(challenges.eventId, ctx.event.id), canOpen(ctx)));
  if (!row) throw notFound('Ese reto ya no está disponible.');
  return { ...row.challenge, site: row.site };
}

export async function solvedBy(tx: Tx, teamId: string | undefined): Promise<Set<string>> {
  if (!teamId) return new Set();
  const rows = await tx.select({ id: solves.challengeId }).from(solves).where(eq(solves.teamId, teamId));
  return new Set(rows.map((row) => row.id));
}

/** Qué hay que resolver antes. Lo que este equipo no puede abrir no cuenta: nunca podría cumplirlo. */
export async function requirementsOf(
  tx: Tx,
  ctx: OrgContext,
  id: string,
  solved: Set<string>,
): Promise<Requirement[]> {
  const rows = await tx
    .select({ id: challenges.id, name: challenges.name })
    .from(challengeRequirements)
    .innerJoin(challenges, eq(challenges.id, challengeRequirements.requiredId))
    .where(and(eq(challengeRequirements.challengeId, id), canOpen(ctx)))
    .orderBy(asc(challenges.name));
  return rows.map((row) => ({ ...row, solved: solved.has(row.id) }));
}

/** ¿Ve todos los retos sin cumplir requisitos? Quien organiza, y todo el mundo cuando el evento terminó. */
export const isOpenToAll = (ctx: OrgContext): boolean => staff(ctx) || eventPhase(ctx.event) === 'ended';

/** Falla si al equipo le falta resolver antes otro reto. */
export async function requireUnlocked(
  tx: Tx,
  ctx: OrgContext,
  id: string,
  solved: Set<string>,
): Promise<void> {
  if (isOpenToAll(ctx) || solved.has(id)) return;
  const pending = (await requirementsOf(tx, ctx, id, solved)).find((item) => !item.solved);
  if (pending) throw forbidden('locked', `Para abrirlo, resuelve antes «${pending.name}».`);
}

export function requireTeam(ctx: OrgContext): TeamRow {
  if (!ctx.participant) throw forbidden('not_enrolled', 'Primero inscríbete en el evento.');
  if (isIncomplete(ctx))
    throw forbidden('incomplete', 'Te faltan datos que pide la organización. Complétalos en «Mi cuenta».');
  const { team } = ctx.participant;
  if (!team)
    throw forbidden('team_required', 'Para participar necesitas un equipo. Crea uno o únete con un código.');
  if (team.banned)
    throw forbidden(
      'banned',
      `${forMode(ctx, 'Tu equipo está sancionado y no puede', 'Tienes una sanción y no puedes')} responder. Habla con la organización.`,
    );
  return team;
}
