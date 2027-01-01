import {
  type MatrixResult,
  normalizeText,
  type Report,
  type ReportGroup,
  type ScoreboardTeam,
  type SolveMatrix,
} from '@innovaverso/contracts';
import { Injectable } from '@nestjs/common';
import { and, count, countDistinct, eq, min, sql } from 'drizzle-orm';
import { audienceOf, partFor } from '../challenges/visibility.js';
import type { OrgContext } from '../core/context.js';
import { Database } from '../core/database.js';
import { challenges, solves, submissionReviews, submissions, teams } from '../database/schema.js';
import { isRanked } from '../scoreboard/ranked.js';
import { ScoreboardService, type Snapshot } from '../scoreboard/scoreboard.service.js';
import { counts, isRight } from '../submissions/list-submissions.js';

/** Equipos en la tabla de la web. La descarga los trae todos. */
const matrixSize = 100;

@Injectable()
export class ReportService {
  constructor(
    private readonly db: Database,
    private readonly scoreboard: ScoreboardService,
  ) {}

  async report(ctx: OrgContext): Promise<Report> {
    const eventId = ctx.event.id;
    const score = await this.scoreboard.score(ctx, true);
    const { topics, sent, first } = await this.db.org(ctx.org.id, async (tx) => ({
      topics: await tx
        .select({ id: challenges.id, topics: challenges.topics })
        .from(challenges)
        .where(eq(challenges.eventId, eventId)),
      sent: await tx
        .select({
          id: submissions.challengeId,
          tried: countDistinct(submissions.teamId),
          attempts: count(),
          wrong: sql<number>`count(*) filter (where not ${isRight})::int`,
        })
        .from(submissions)
        .innerJoin(teams, and(eq(teams.id, submissions.teamId), isRanked))
        .leftJoin(submissionReviews, eq(submissionReviews.submissionId, submissions.id))
        .where(and(eq(submissions.eventId, eventId), counts))
        .groupBy(submissions.challengeId),
      first: await tx
        .select({ id: solves.challengeId, at: min(solves.createdAt) })
        .from(solves)
        .innerJoin(teams, and(eq(teams.id, solves.teamId), isRanked))
        .where(eq(solves.eventId, eventId))
        .groupBy(solves.challengeId),
    }));
    const list = score.list.map(({ id, name, category, difficulty, moduleId }) => {
      const firstAt = first.find((row) => row.id === id)?.at;
      const { tried, attempts, wrong } = sent.find((row) => row.id === id) ?? {
        tried: 0,
        attempts: 0,
        wrong: 0,
      };
      return {
        id,
        name,
        category,
        difficulty,
        ...score.challenges.get(id)!,
        audience: audienceOf(score, moduleId),
        tried,
        attempts,
        wrong,
        firstSolveMinutes: firstAt
          ? Math.max(0, Math.round((firstAt.getTime() - ctx.event.startsAt.getTime()) / 60_000))
          : null,
      };
    });
    return {
      teams: score.teams.length,
      points: score.teams.map((team) => team.points),
      challenges: list,
      divisions: ctx.divisions.map((division) => {
        const members = score.teams.filter((team) => team.divisionId === division.id);
        return {
          name: division.name,
          teams: members.length,
          averagePoints: Math.round(average(members.map((team) => team.points))),
          averageSolves: Math.round(average(members.map((team) => team.solved.length)) * 10) / 10,
        };
      }),
      categories: groupBy(list, (row) => [row.category]),
      topics: groupBy(list, (row) => topics.find(({ id }) => id === row.id)?.topics ?? []),
    };
  }

  /** Con `all`, todos los equipos; si no, los primeros. */
  async matrix(
    ctx: OrgContext,
    { division, all }: { division?: string; all?: boolean },
  ): Promise<SolveMatrix> {
    const score = await this.scoreboard.score(ctx, true);
    const answered = await this.db.org(ctx.org.id, (tx) =>
      tx
        .selectDistinct({ teamId: submissions.teamId, challengeId: submissions.challengeId })
        .from(submissions)
        .leftJoin(submissionReviews, eq(submissionReviews.submissionId, submissions.id))
        .where(and(eq(submissions.eventId, ctx.event.id), counts)),
    );
    const tried = new Set(answered.map((row) => `${row.teamId} ${row.challengeId}`));
    const listed = score.teams.filter((team) => !division || team.divisionId === division);
    const resultsOf = resultsFrom(score, tried);
    return {
      challenges: score.list.map(({ id, name, category }) => ({
        id,
        name,
        category,
        points: score.challenges.get(id)!.points,
      })),
      teams: (all ? listed : listed.slice(0, matrixSize)).map((team) => ({
        id: team.id,
        name: team.name,
        divisionId: team.divisionId,
        points: team.points,
        results: resultsOf(team),
      })),
      total: listed.length,
    };
  }
}

/** Resultados de un equipo, reto por reto. `tried` lleva pares «equipo reto». */
function resultsFrom(score: Snapshot, tried: Set<string>) {
  const openTo = new Map<string | null, Set<string>>();
  return (team: ScoreboardTeam): MatrixResult[] => {
    const open =
      openTo.get(team.divisionId) ?? new Set(partFor(score, team.divisionId).list.map(({ id }) => id));
    openTo.set(team.divisionId, open);
    const solved = new Set(team.solved);
    return score.list.map(({ id }) => {
      if (solved.has(id)) return 'solved';
      if (tried.has(`${team.id} ${id}`)) return 'tried';
      return open.has(id) ? 'none' : 'closed';
    });
  };
}

const average = (values: number[]): number =>
  values.length === 0 ? 0 : values.reduce((sum, value) => sum + value, 0) / values.length;

/** Junta los retos por nombre, sin fijarse en tildes ni mayúsculas, y suma lo que se logró en cada grupo. */
function groupBy(list: Report['challenges'], namesOf: (row: Report['challenges'][number]) => string[]) {
  const groups = new Map<string, { name: string; rows: Report['challenges'] }>();
  for (const row of list)
    for (const name of namesOf(row)) {
      const group = groups.get(normalizeText(name)) ?? { name, rows: [] };
      group.rows.push(row);
      groups.set(normalizeText(name), group);
    }
  return [...groups.values()].map(({ name, rows }): ReportGroup => {
    const sum = (read: (row: (typeof rows)[number]) => number) =>
      rows.reduce((total, row) => total + read(row), 0);
    const possible = sum((row) => row.audience);
    return {
      name,
      challenges: rows.length,
      solvedShare: possible === 0 ? 0 : Math.round((100 * sum((row) => row.solves)) / possible),
    };
  });
}
