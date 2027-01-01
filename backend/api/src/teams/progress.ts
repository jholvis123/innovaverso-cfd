import type { ChallengeProgress } from '@innovaverso/contracts';
import { and, eq, sql } from 'drizzle-orm';
import { partFor } from '../challenges/visibility.js';
import type { OrgContext } from '../core/context.js';
import type { Tx } from '../core/database.js';
import { memberships, solves, submissions } from '../database/schema.js';
import type { Snapshot } from '../scoreboard/scoreboard.service.js';

/** Cómo le va a un equipo, o a una sola de sus personas, con cada reto que puede ver o que ya intentó. */
export async function progressOf(
  tx: Tx,
  ctx: OrgContext,
  score: Snapshot,
  who: { teamId: string } | { membershipId: string },
  divisionId: string | null,
): Promise<ChallengeProgress[]> {
  const own = (table: typeof submissions | typeof solves) =>
    and(
      eq(table.eventId, ctx.event.id),
      'teamId' in who ? eq(table.teamId, who.teamId) : eq(table.membershipId, who.membershipId),
    );
  const sent = await tx
    .select({ id: submissions.challengeId, attempts: sql<number>`count(*)::int` })
    .from(submissions)
    .where(own(submissions))
    .groupBy(submissions.challengeId);
  const solved = await tx
    .select({ id: solves.challengeId, at: solves.createdAt, by: memberships.displayName })
    .from(solves)
    .innerJoin(memberships, eq(memberships.id, solves.membershipId))
    .where(own(solves));
  const attemptsOf = new Map(sent.map(({ id, attempts }) => [id, attempts]));
  const solveOf = new Map(solved.map((solve) => [solve.id, solve]));
  const visible = new Set(partFor(score, divisionId).list.map(({ id }) => id));
  const rows = score.list.filter(({ id }) => visible.has(id) || attemptsOf.has(id));
  return rows.map(({ id, name, category }) => {
    const solve = solveOf.get(id);
    const attempts = attemptsOf.get(id) ?? 0;
    return {
      id,
      name,
      category,
      points: score.challenges.get(id)!.points,
      state: solve ? 'solved' : attempts > 0 ? 'tried' : 'pending',
      attempts,
      solvedAt: solve?.at.toISOString() ?? null,
      by: solve?.by ?? null,
    };
  });
}
