import type { SubmissionRow } from '@innovaverso/contracts';
import { and, desc, eq, ilike, or, type SQL, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import type { Tx } from '../core/database.js';
import { challenges, memberships, solves, submissions, teams } from '../database/schema.js';

const owner = alias(teams, 'owner');

/** Cuenta como correcta también la respuesta que se dio por buena después. */
const accepted = sql<boolean>`(${submissions.correct} or ${solves.id} is not null)`;

export interface SubmissionFilter {
  eventId: string;
  result: 'all' | 'correct' | 'incorrect';
  search: string;
  challengeId?: string | undefined;
  teamId?: string | undefined;
}

function conditions(filter: SubmissionFilter): SQL | undefined {
  const like = `%${filter.search.replace(/[\\%_]/g, '\\$&')}%`;
  return and(
    eq(submissions.eventId, filter.eventId),
    filter.challengeId ? eq(submissions.challengeId, filter.challengeId) : undefined,
    filter.teamId ? eq(submissions.teamId, filter.teamId) : undefined,
    filter.result === 'correct' ? accepted : filter.result === 'incorrect' ? sql`not ${accepted}` : undefined,
    filter.search
      ? or(
          ilike(teams.name, like),
          ilike(challenges.name, like),
          ilike(memberships.displayName, like),
          ilike(submissions.answer, like),
        )
      : undefined,
  );
}

export async function listSubmissions(
  tx: Tx,
  filter: SubmissionFilter,
  limit: number,
  offset = 0,
): Promise<SubmissionRow[]> {
  const rows = await tx
    .select({
      id: submissions.id,
      at: submissions.createdAt,
      team: { id: teams.id, name: teams.name },
      person: memberships.displayName,
      challenge: { id: challenges.id, name: challenges.name },
      answer: submissions.answer,
      correct: accepted,
      sharedFrom: owner.name,
    })
    .from(submissions)
    .innerJoin(teams, eq(teams.id, submissions.teamId))
    .innerJoin(challenges, eq(challenges.id, submissions.challengeId))
    .innerJoin(memberships, eq(memberships.id, submissions.membershipId))
    .leftJoin(solves, eq(solves.submissionId, submissions.id))
    .leftJoin(owner, eq(owner.id, submissions.sharedFromTeamId))
    .where(conditions(filter))
    .orderBy(desc(submissions.createdAt), desc(submissions.id))
    .limit(limit)
    .offset(offset);
  return rows.map((row) => ({ ...row, at: row.at.toISOString() }));
}

export async function countSubmissions(tx: Tx, filter: SubmissionFilter): Promise<number> {
  const [row] = await tx
    .select({ total: sql<number>`count(*)::int` })
    .from(submissions)
    .innerJoin(teams, eq(teams.id, submissions.teamId))
    .innerJoin(challenges, eq(challenges.id, submissions.challengeId))
    .innerJoin(memberships, eq(memberships.id, submissions.membershipId))
    .leftJoin(solves, eq(solves.submissionId, submissions.id))
    .where(conditions(filter));
  return row!.total;
}
