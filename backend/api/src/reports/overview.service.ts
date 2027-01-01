import { eventPhase, type Overview, type OverviewAlert, plural } from '@innovaverso/contracts';
import { Injectable } from '@nestjs/common';
import { and, asc, desc, eq, gt, inArray, isNull, lt, sql } from 'drizzle-orm';
import { isNearMiss } from '../challenges/answers.js';
import { audienceOf } from '../challenges/visibility.js';
import { audit } from '../core/audit.js';
import type { OrgContext } from '../core/context.js';
import { Database, type Tx } from '../core/database.js';
import { conflict, notFound } from '../core/errors.js';
import { LiveBus } from '../core/live-bus.js';
import {
  auditLog,
  challengeAnswers,
  challengeRequirements,
  challenges,
  invitations,
  memberships,
  participants,
  solves,
  submissionReviews,
  submissions,
  teams,
} from '../database/schema.js';
import { isRanked } from '../scoreboard/ranked.js';
import { ScoreboardService, type Snapshot } from '../scoreboard/scoreboard.service.js';
import { counts, isRight, listSubmissions } from '../submissions/list-submissions.js';
import { saveVerdict, settleAll } from '../submissions/submissions.service.js';

const minute = 60_000;
/** Tramos posibles del gráfico, en minutos: se usa el menor que deje como máximo 14 columnas. */
const steps = [5, 10, 15, 30, 60, 120, 180, 360, 720, 1440, 2880, 10_080];
const maxColumns = 14;

const helperRoles = ['author', 'admin'] as const;

@Injectable()
export class OverviewService {
  constructor(
    private readonly db: Database,
    private readonly live: LiveBus,
    private readonly scoreboard: ScoreboardService,
  ) {}

  async overview(ctx: OrgContext): Promise<Overview> {
    const eventId = ctx.event.id;
    const score = await this.scoreboard.score(ctx, true);
    return this.db.org(ctx.org.id, async (tx) => {
      const changes = await tx.select().from(auditLog).orderBy(desc(auditLog.createdAt)).limit(6);
      return {
        phase: eventPhase(ctx.event),
        teams: await tx.$count(teams, and(eq(teams.eventId, eventId), isRanked)),
        people: await tx.$count(participants, eq(participants.eventId, eventId)),
        solves: await tx.$count(solves, eq(solves.eventId, eventId)),
        submissions: await tx.$count(submissions, eq(submissions.eventId, eventId)),
        visibleChallenges: await tx.$count(
          challenges,
          and(eq(challenges.eventId, eventId), eq(challenges.state, 'visible')),
        ),
        helpers:
          (await tx.$count(memberships, inArray(memberships.role, helperRoles))) +
          (await tx.$count(
            invitations,
            and(
              inArray(invitations.role, helperRoles),
              gt(invitations.expiresAt, sql`now()`),
              lt(invitations.uses, invitations.maxUses),
            ),
          )),
        alerts: await this.alerts(tx, ctx, score),
        rhythm: await this.rhythm(tx, ctx),
        latest: await listSubmissions(tx, { eventId }, 6),
        changes: changes.map((row) => ({
          id: row.id,
          at: row.createdAt.toISOString(),
          who: row.actorName,
          what: row.summary,
        })),
      };
    });
  }

  /** Acepta tildes y mayúsculas distintas en un reto, y da por buenas las respuestas que fallaron solo por eso. */
  async acceptNearMisses(ctx: OrgContext, challengeId: string): Promise<void> {
    await this.db.org(ctx.org.id, async (tx) => {
      const challenge = await this.find(tx, ctx, challengeId);
      const misses = await this.nearMisses(tx, ctx, challengeId);
      await tx
        .update(challengeAnswers)
        .set({ tolerant: true })
        .where(eq(challengeAnswers.challengeId, challengeId));
      if (misses.length > 0) await saveVerdict(tx, ctx, misses, 'accepted');
      const affected = await settleAll(tx, ctx, misses);
      await audit(
        tx,
        ctx,
        `aceptó tildes y mayúsculas distintas en «${challenge.name}» (${plural(affected, 'equipo', 'equipos')})`,
      );
      await this.live.publish(tx, ctx.org.id, { type: 'challenges' });
    });
  }

  async removeRequirements(ctx: OrgContext, challengeId: string): Promise<void> {
    await this.db.org(ctx.org.id, async (tx) => {
      const challenge = await this.find(tx, ctx, challengeId);
      const removed = await tx
        .delete(challengeRequirements)
        .where(eq(challengeRequirements.challengeId, challengeId));
      if (removed.rowCount === 0) throw conflict('no_requirements', 'Ese reto ya no tiene requisitos.');
      await audit(tx, ctx, `quitó los requisitos de «${challenge.name}»`);
      await this.live.publish(tx, ctx.org.id, { type: 'challenges' });
    });
  }

  private async find(tx: Tx, ctx: OrgContext, id: string) {
    const [row] = await tx
      .select()
      .from(challenges)
      .where(and(eq(challenges.id, id), eq(challenges.eventId, ctx.event.id)));
    if (!row) throw notFound('Ese reto ya no existe.');
    return row;
  }

  private async alerts(tx: Tx, ctx: OrgContext, score: Snapshot): Promise<OverviewAlert[]> {
    const eventId = ctx.event.id;
    const phase = eventPhase(ctx.event);
    const visible = await tx
      .select({
        id: challenges.id,
        name: challenges.name,
        solves: tx.$count(solves, eq(solves.challengeId, challenges.id)),
        attempts: tx.$count(submissions, eq(submissions.challengeId, challenges.id)),
      })
      .from(challenges)
      .where(and(eq(challenges.eventId, eventId), eq(challenges.state, 'visible')))
      .orderBy(asc(challenges.name));
    if (visible.length === 0) {
      const detail =
        phase === 'upcoming'
          ? 'Publica al menos uno antes de que empiece el evento.'
          : 'Los participantes no ven ningún reto.';
      return [
        {
          id: 'empty',
          kind: 'no_visible_challenges',
          title: 'No hay retos publicados',
          detail,
          challengeId: null,
          fix: null,
        },
      ];
    }
    if (phase === 'upcoming') return [];

    const alerts: OverviewAlert[] = [];
    const misses = await this.nearMisses(tx, ctx);
    for (const challenge of visible) {
      const teamsAffected = new Set(
        misses.filter((miss) => miss.challengeId === challenge.id).map((miss) => miss.teamId),
      ).size;
      if (teamsAffected > 0)
        alerts.push({
          id: `near:${challenge.id}`,
          kind: 'near_misses',
          title: challenge.name,
          detail: `${plural(teamsAffected, 'equipo falló', 'equipos fallaron')} solo por una tilde o una mayúscula.`,
          challengeId: challenge.id,
          fix: 'accept_near_misses',
        });
      if (challenge.solves === 0 && challenge.attempts >= 10)
        alerts.push({
          id: `none:${challenge.id}`,
          kind: 'no_solves',
          title: challenge.name,
          detail: `${plural(challenge.attempts, 'intento', 'intentos')} y ningún acierto. Revisa la respuesta o añade una pista.`,
          challengeId: challenge.id,
          fix: null,
        });
    }

    const shared = await tx
      .select({
        challengeId: challenges.id,
        name: challenges.name,
        total: sql<number>`count(distinct ${submissions.teamId})::int`,
      })
      .from(submissions)
      .innerJoin(challenges, eq(challenges.id, submissions.challengeId))
      .where(and(eq(submissions.eventId, eventId), sql`${submissions.sharedFromTeamId} is not null`))
      .groupBy(challenges.id);
    for (const row of shared)
      alerts.push({
        id: `shared:${row.challengeId}`,
        kind: 'shared_answer',
        title: row.name,
        detail: `${plural(row.total, 'equipo envió', 'equipos enviaron')} la respuesta de otro equipo. Míralo en los envíos.`,
        challengeId: row.challengeId,
        fix: null,
      });

    alerts.push(...(await this.lockedAlerts(tx, ctx, score)));
    return alerts;
  }

  /** Retos que casi nadie puede abrir cuando ya pasó un cuarto del evento. */
  private async lockedAlerts(tx: Tx, ctx: OrgContext, score: Snapshot) {
    const elapsed =
      (Date.now() - ctx.event.startsAt.getTime()) /
      (ctx.event.endsAt.getTime() - ctx.event.startsAt.getTime());
    if (elapsed < 0.25) return [];
    const byId = new Map(score.list.map((challenge) => [challenge.id, challenge]));
    const links = await tx.select().from(challengeRequirements);
    return links.flatMap((link): OverviewAlert[] => {
      const challenge = byId.get(link.challengeId);
      const required = byId.get(link.requiredId);
      if (!challenge || !required) return [];
      const total = audienceOf(score, challenge.moduleId);
      const able = score.challenges.get(required.id)!.solves;
      if (total < 4 || able / total >= 0.25) return [];
      return [
        {
          id: `locked:${challenge.id}:${required.id}`,
          kind: 'locked_for_most',
          title: challenge.name,
          detail: `Solo ${able} de ${plural(total, 'equipo puede', 'equipos pueden')} abrirlo: exige resolver antes «${required.name}».`,
          challengeId: challenge.id,
          fix: 'remove_requirements',
        },
      ];
    });
  }

  /** Respuestas que serían correctas si se aceptaran tildes y mayúsculas distintas, de la más antigua a la más nueva. */
  private async nearMisses(tx: Tx, ctx: OrgContext, challengeId?: string) {
    const rows = await tx
      .select({ submission: submissions, rule: challengeAnswers })
      .from(submissions)
      .innerJoin(
        challengeAnswers,
        and(eq(challengeAnswers.challengeId, submissions.challengeId), eq(challengeAnswers.tolerant, false)),
      )
      .leftJoin(
        solves,
        and(eq(solves.challengeId, submissions.challengeId), eq(solves.teamId, submissions.teamId)),
      )
      .leftJoin(submissionReviews, eq(submissionReviews.submissionId, submissions.id))
      .where(
        and(
          eq(submissions.eventId, ctx.event.id),
          eq(submissions.correct, false),
          isNull(solves.id),
          isNull(submissionReviews.verdict),
          challengeId ? eq(submissions.challengeId, challengeId) : undefined,
        ),
      )
      .orderBy(asc(submissions.createdAt));
    return rows
      .filter(({ submission, rule }) => isNearMiss(rule, submission.answer))
      .map((row) => row.submission);
  }

  private async rhythm(tx: Tx, ctx: OrgContext): Promise<Overview['rhythm']> {
    const start = ctx.event.startsAt.getTime();
    const end = Math.min(Date.now(), ctx.event.endsAt.getTime());
    if (end <= start) return [];
    const step =
      (steps.find((value) => (end - start) / (value * minute) <= maxColumns) ?? steps.at(-1)!) * minute;
    const column = sql<number>`floor(extract(epoch from ${submissions.createdAt} - ${ctx.event.startsAt.toISOString()}::timestamptz) * 1000 / ${step}::float8)::int`;
    const rows = await tx
      .select({ column, correct: isRight, total: sql<number>`count(*)::int` })
      .from(submissions)
      .leftJoin(submissionReviews, eq(submissionReviews.submissionId, submissions.id))
      .where(and(eq(submissions.eventId, ctx.event.id), counts))
      .groupBy(sql`1`, sql`2`);
    const count = (index: number, correct: boolean) =>
      rows.find((row) => row.column === index && row.correct === correct)?.total ?? 0;
    return Array.from({ length: Math.min(maxColumns, Math.ceil((end - start) / step)) }, (_, index) => ({
      from: new Date(start + index * step).toISOString(),
      to: new Date(Math.min(start + (index + 1) * step, end)).toISOString(),
      correct: count(index, true),
      incorrect: count(index, false),
    }));
  }
}
