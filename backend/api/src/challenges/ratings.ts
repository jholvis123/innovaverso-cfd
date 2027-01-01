import type { ChallengeRatings, RatingCount } from '@innovaverso/contracts';
import { desc, eq, sql } from 'drizzle-orm';
import type { Tx } from '../core/database.js';
import { challengeRatings, memberships } from '../database/schema.js';

export async function countRatings(tx: Tx, challengeId: string): Promise<RatingCount> {
  const [row] = await tx
    .select({
      up: sql<number>`(count(*) filter (where ${challengeRatings.positive}))::int`,
      down: sql<number>`(count(*) filter (where not ${challengeRatings.positive}))::int`,
    })
    .from(challengeRatings)
    .where(eq(challengeRatings.challengeId, challengeId));
  return row!;
}

/** Todo lo que opinaron de un reto, con nombres: solo lo ve la organización. */
export async function readRatings(tx: Tx, challengeId: string): Promise<ChallengeRatings> {
  const rows = await tx
    .select({
      who: memberships.displayName,
      positive: challengeRatings.positive,
      comment: challengeRatings.comment,
      at: challengeRatings.createdAt,
    })
    .from(challengeRatings)
    .innerJoin(memberships, eq(memberships.id, challengeRatings.membershipId))
    .where(eq(challengeRatings.challengeId, challengeId))
    .orderBy(desc(challengeRatings.createdAt));
  const up = rows.filter((row) => row.positive).length;
  return {
    up,
    down: rows.length - up,
    comments: rows.filter((row) => row.comment).map((row) => ({ ...row, at: row.at.toISOString() })),
  };
}
