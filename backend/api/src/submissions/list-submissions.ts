import type { SubmissionResult, SubmissionRow } from '@innovaverso/contracts';
import { and, desc, eq, ilike, or, type SQL, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import type { Tx } from '../core/database.js';
import {
  challenges,
  memberships,
  solves,
  submissionReviews,
  submissions,
  teams,
} from '../database/schema.js';

const owner = alias(teams, 'owner');
const { verdict } = submissionReviews;

/** Con `submissionReviews` unida: las anuladas no cuentan, ni como acierto ni como fallo. */
export const counts = sql<boolean>`${verdict} is distinct from 'annulled'`;
/** Con `submissionReviews` unida: era correcta o la organización la dio por buena. */
export const isRight = sql<boolean>`(${counts} and (${submissions.correct} or ${verdict} is not null))`;

/** Cómo quedó una respuesta. En un reto que pide varias, solo la que lo completó es correcta del todo. */
const result = sql<SubmissionResult>`case
  when ${verdict} = 'annulled' then 'annulled'
  when not ${isRight} then 'incorrect'
  when ${challenges.solveRule} = 'any' or ${solves.id} is not null then 'correct'
  else 'partial' end`;

export interface SubmissionFilter {
  eventId: string;
  result?: 'all' | SubmissionResult;
  search?: string;
  challengeId?: string | undefined;
  teamId?: string | undefined;
}

function conditions({ eventId, result: wanted, search, challengeId, teamId }: SubmissionFilter) {
  const like = `%${search?.replace(/[\\%_]/g, '\\$&')}%`;
  return and(
    eq(submissions.eventId, eventId),
    challengeId ? eq(submissions.challengeId, challengeId) : undefined,
    teamId ? eq(submissions.teamId, teamId) : undefined,
    wanted && wanted !== 'all' ? eq(result, wanted) : undefined,
    search
      ? or(
          ilike(teams.name, like),
          ilike(challenges.name, like),
          ilike(memberships.displayName, like),
          ilike(submissions.answer, like),
        )
      : undefined,
  );
}

/** El acierto que consiguió esta respuesta, si lo consiguió. */
const itsSolve = (): SQL =>
  and(
    eq(solves.challengeId, submissions.challengeId),
    eq(solves.teamId, submissions.teamId),
    eq(solves.submissionId, submissions.id),
  )!;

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
      result,
      reviewer: submissionReviews.reviewer,
      sharedFrom: owner.name,
    })
    .from(submissions)
    .innerJoin(teams, eq(teams.id, submissions.teamId))
    .innerJoin(challenges, eq(challenges.id, submissions.challengeId))
    .innerJoin(memberships, eq(memberships.id, submissions.membershipId))
    .leftJoin(submissionReviews, eq(submissionReviews.submissionId, submissions.id))
    .leftJoin(solves, itsSolve())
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
    .leftJoin(submissionReviews, eq(submissionReviews.submissionId, submissions.id))
    .leftJoin(solves, itsSolve())
    .where(conditions(filter));
  return row!.total;
}
