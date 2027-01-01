import type { AnswerParts, AnswerRule, SolveRule } from '@innovaverso/contracts';
import { and, asc, eq, isNull, or, sql } from 'drizzle-orm';
import type { OrgContext } from '../core/context.js';
import type { Tx } from '../core/database.js';
import {
  challengeAnswers,
  challenges,
  memberships,
  participants,
  solves,
  submissionReviews,
  submissions,
} from '../database/schema.js';
import { matches } from './answers.js';

/** Una respuesta que cuenta como correcta. */
interface RightAnswer {
  membershipId: string;
  answer: string;
  /** La dio por buena la organización: puede no coincidir con ninguna de las aceptadas. */
  byHand: boolean;
}
type Member = { id: string; name: string };

/** Cuánto lleva un equipo de lo que pide un reto. */
export function countParts(
  solveRule: SolveRule,
  rules: AnswerRule[],
  members: Member[],
  right: RightAnswer[],
): AnswerParts {
  if (solveRule === 'members') {
    const waiting = members.filter(({ id }) => !right.some((sent) => sent.membershipId === id));
    return {
      done: members.length - waiting.length,
      total: members.length,
      waiting: waiting.map((member) => member.name),
    };
  }
  if (solveRule === 'all' && rules.length > 1) {
    const found = rules.filter((rule) => right.some((sent) => matches(rule, sent.answer))).length;
    const others = right.filter(
      (sent) => sent.byHand && !rules.some((rule) => matches(rule, sent.answer)),
    ).length;
    return { done: Math.min(rules.length, found + others), total: rules.length, waiting: [] };
  }
  return { done: Math.min(1, right.length), total: 1, waiting: [] };
}

export const isComplete = ({ done, total }: AnswerParts): boolean => done >= total;

/** ¿Una sola respuesta no basta? */
export const asksForMore = (solveRule: SolveRule, rules: AnswerRule[], mode: string): boolean =>
  (solveRule === 'all' && rules.length > 1) || (solveRule === 'members' && mode === 'teams');

export const rulesOf = (tx: Tx, challengeId: string) =>
  tx
    .select()
    .from(challengeAnswers)
    .where(eq(challengeAnswers.challengeId, challengeId))
    .orderBy(asc(challengeAnswers.id));

export const membersOf = (tx: Tx, teamId: string): Promise<Member[]> =>
  tx
    .select({ id: memberships.id, name: memberships.displayName })
    .from(participants)
    .innerJoin(memberships, eq(memberships.id, participants.membershipId))
    .where(eq(participants.teamId, teamId))
    .orderBy(asc(memberships.displayName));

/** Las respuestas correctas de un equipo a un reto, de la primera a la última. Las anuladas no cuentan. */
export async function rightAnswers(tx: Tx, challengeId: string, teamId: string) {
  const { verdict } = submissionReviews;
  const rows = await tx
    .select({ submission: submissions, verdict })
    .from(submissions)
    .leftJoin(submissionReviews, eq(submissionReviews.submissionId, submissions.id))
    .where(
      and(
        eq(submissions.teamId, teamId),
        eq(submissions.challengeId, challengeId),
        or(eq(verdict, 'accepted'), and(eq(submissions.correct, true), isNull(verdict))),
      ),
    )
    .orderBy(asc(submissions.createdAt), asc(submissions.id));
  return rows.map(({ submission, verdict }) => ({ ...submission, byHand: verdict !== null }));
}

/** Las respuestas de un equipo a un reto se atienden de una en una. */
export const lockAnswers = (tx: Tx, challengeId: string, teamId: string) =>
  tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`${challengeId}:${teamId}`}, 0))`);

/**
 * Decide de nuevo si un equipo tiene resuelto un reto, con las respuestas que cuentan ahora. Hace falta
 * cuando la organización da por buena una respuesta o la anula. El acierto lleva la hora de la respuesta
 * que lo completó, no la de la revisión.
 */
export async function settle(tx: Tx, ctx: OrgContext, challengeId: string, teamId: string): Promise<void> {
  await lockAnswers(tx, challengeId, teamId);
  const [challenge] = await tx
    .select({ solveRule: challenges.solveRule })
    .from(challenges)
    .where(eq(challenges.id, challengeId));
  const rules = await rulesOf(tx, challengeId);
  const members = await membersOf(tx, teamId);
  const right = await rightAnswers(tx, challengeId, teamId);
  const last = right.find((_, index) =>
    isComplete(countParts(challenge!.solveRule, rules, members, right.slice(0, index + 1))),
  );
  await tx.delete(solves).where(and(eq(solves.challengeId, challengeId), eq(solves.teamId, teamId)));
  if (!last) return;
  await tx.insert(solves).values({
    orgId: ctx.org.id,
    eventId: ctx.event.id,
    challengeId,
    teamId,
    membershipId: last.membershipId,
    submissionId: last.id,
    createdAt: last.createdAt,
  });
}

/** Intentos que le quedan a un equipo y, si los gastó y puede volver a tenerlos, desde cuándo. */
export function remainingAttempts(
  max: number | null,
  retryMinutes: number | null,
  { total, last }: { total: number; last: Date | null },
  now = new Date(),
): { left: number | null; retryAt: Date | null } {
  if (max === null) return { left: null, retryAt: null };
  if (retryMinutes === null || !last) return { left: Math.max(0, max - total), retryAt: null };
  const used = total % max;
  const retryAt = new Date(last.getTime() + retryMinutes * 60_000);
  return used === 0 && retryAt > now ? { left: 0, retryAt } : { left: max - used, retryAt: null };
}
