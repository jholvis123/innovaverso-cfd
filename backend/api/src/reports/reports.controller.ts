import {
  type ActivityRow,
  idSchema,
  type Overview,
  type Page,
  pageQuerySchema,
  type Report,
  type SubmissionRow,
  submissionQuerySchema,
} from '@innovaverso/contracts';
import { Controller, Get, Header, HttpCode, Param, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { and, asc, count, countDistinct, desc, eq, ilike, min, or } from 'drizzle-orm';
import type { z } from 'zod';
import { Access } from '../core/access.js';
import { Org, type OrgContext } from '../core/context.js';
import { Database } from '../core/database.js';
import { auditLog, challenges, memberships, participants, solves, submissions } from '../database/schema.js';
import { ScoreboardService } from '../scoreboard/scoreboard.service.js';
import { toCsv } from './csv.js';
import { OverviewService } from './overview.service.js';
import { countSubmissions, listSubmissions } from './submissions.js';

const pageSize = 50;
const maxExport = 100_000;
const challengeParam = { schema: idSchema };

@ApiTags('Resumen e informes')
@Controller('o/:slug/admin')
@Access('author')
export class ReportsController {
  constructor(
    private readonly db: Database,
    private readonly overviews: OverviewService,
    private readonly scoreboard: ScoreboardService,
  ) {}

  @Get('overview')
  overview(@Org() ctx: OrgContext): Promise<Overview> {
    return this.overviews.overview(ctx);
  }

  @Post('alerts/:challenge/accept-near-misses')
  @HttpCode(204)
  @Access('admin')
  acceptNearMisses(
    @Org() ctx: OrgContext,
    @Param('challenge', challengeParam) challenge: string,
  ): Promise<void> {
    return this.overviews.acceptNearMisses(ctx, challenge);
  }

  @Post('alerts/:challenge/remove-requirements')
  @HttpCode(204)
  removeRequirements(
    @Org() ctx: OrgContext,
    @Param('challenge', challengeParam) challenge: string,
  ): Promise<void> {
    return this.overviews.removeRequirements(ctx, challenge);
  }

  @Get('submissions')
  submissions(
    @Org() ctx: OrgContext,
    @Query({ schema: submissionQuerySchema }) query: z.output<typeof submissionQuerySchema>,
  ): Promise<Page<SubmissionRow>> {
    const filter = { ...query, eventId: ctx.event.id };
    return this.db.org(ctx.org.id, async (tx) => ({
      items: await listSubmissions(tx, filter, pageSize, (query.page - 1) * pageSize),
      total: await countSubmissions(tx, filter),
      page: query.page,
      pageSize,
    }));
  }

  @Get('activity')
  @Access('admin')
  activity(
    @Org() ctx: OrgContext,
    @Query({ schema: pageQuerySchema }) query: z.output<typeof pageQuerySchema>,
  ): Promise<Page<ActivityRow>> {
    const like = `%${query.search.replace(/[\\%_]/g, '\\$&')}%`;
    const filter = query.search
      ? or(ilike(auditLog.summary, like), ilike(auditLog.actorName, like))
      : undefined;
    return this.db.org(ctx.org.id, async (tx) => {
      const rows = await tx
        .select()
        .from(auditLog)
        .where(filter)
        .orderBy(desc(auditLog.createdAt))
        .limit(pageSize)
        .offset((query.page - 1) * pageSize);
      return {
        items: rows.map((row) => ({
          id: row.id,
          at: row.createdAt.toISOString(),
          who: row.actorName,
          what: row.summary,
        })),
        total: await tx.$count(auditLog, filter),
        page: query.page,
        pageSize,
      };
    });
  }

  @Get('report')
  async report(@Org() ctx: OrgContext): Promise<Report> {
    const score = await this.scoreboard.score(ctx, true);
    const { rows, sent, first } = await this.db.org(ctx.org.id, async (tx) => ({
      rows: await tx
        .select()
        .from(challenges)
        .where(and(eq(challenges.eventId, ctx.event.id), eq(challenges.state, 'visible')))
        .orderBy(asc(challenges.category), asc(challenges.points)),
      sent: await tx
        .select({ id: submissions.challengeId, attempts: count(), tried: countDistinct(submissions.teamId) })
        .from(submissions)
        .where(eq(submissions.eventId, ctx.event.id))
        .groupBy(submissions.challengeId),
      first: await tx
        .select({ id: solves.challengeId, at: min(solves.createdAt) })
        .from(solves)
        .where(eq(solves.eventId, ctx.event.id))
        .groupBy(solves.challengeId),
    }));
    const total = score.teams.length;
    const average = (values: number[]) =>
      values.length === 0 ? 0 : values.reduce((sum, value) => sum + value, 0) / values.length;
    const list = rows.map(({ id, name, category, difficulty }) => {
      const numbers = sent.find((row) => row.id === id);
      const firstAt = first.find((row) => row.id === id)?.at;
      return {
        id,
        name,
        category,
        difficulty,
        solves: score.challenges.get(id)?.solves ?? 0,
        tried: numbers?.tried ?? 0,
        attempts: numbers?.attempts ?? 0,
        firstSolveMinutes: firstAt
          ? Math.max(0, Math.round((firstAt.getTime() - ctx.event.startsAt.getTime()) / 60_000))
          : null,
      };
    });
    return {
      teams: total,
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
      categories: [...new Set(list.map((row) => row.category))].map((name) => {
        const own = list.filter((row) => row.category === name);
        const solved = own.reduce((sum, row) => sum + row.solves, 0);
        return {
          name,
          challenges: own.length,
          solvedShare: total === 0 ? 0 : Math.round((100 * solved) / (own.length * total)),
        };
      }),
    };
  }

  @Get('report/results.csv')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="resultados.csv"')
  @Header('Cache-Control', 'private, no-store')
  async results(@Org() ctx: OrgContext): Promise<string> {
    const score = await this.scoreboard.score(ctx, true);
    const people = await this.db.org(ctx.org.id, (tx) =>
      tx
        .select({ teamId: participants.teamId, name: memberships.displayName })
        .from(participants)
        .innerJoin(memberships, eq(memberships.id, participants.membershipId))
        .where(eq(participants.eventId, ctx.event.id))
        .orderBy(asc(memberships.displayName)),
    );
    return toCsv(
      ['Puesto', 'Equipo', 'División', 'Personas', 'Puntos', 'Retos resueltos', 'Último acierto'],
      score.teams.map((team) => [
        team.position ?? '',
        team.name,
        ctx.divisions.find((division) => division.id === team.divisionId)?.name ?? '',
        people
          .filter((person) => person.teamId === team.id)
          .map((person) => person.name)
          .join(' · '),
        team.points,
        team.solved.length,
        team.lastGainAt ? localTime(ctx, new Date(team.lastGainAt)) : '',
      ]),
    );
  }

  @Get('report/submissions.csv')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="envios.csv"')
  @Header('Cache-Control', 'private, no-store')
  async submissionsCsv(@Org() ctx: OrgContext): Promise<string> {
    const rows = await this.db.org(ctx.org.id, (tx) =>
      listSubmissions(tx, { eventId: ctx.event.id, result: 'all', search: '' }, maxExport),
    );
    return toCsv(
      ['Fecha', 'Equipo', 'Persona', 'Reto', 'Respuesta', 'Resultado', 'Respuesta de'],
      rows.map((row) => [
        localTime(ctx, new Date(row.at)),
        row.team.name,
        row.person,
        row.challenge.name,
        row.answer,
        row.correct ? 'Correcta' : 'Incorrecta',
        row.sharedFrom ?? '',
      ]),
    );
  }
}

/** Fecha en la zona horaria de la organización, en un formato que las hojas de cálculo reconocen. */
const localTime = (ctx: OrgContext, date: Date): string =>
  new Intl.DateTimeFormat('sv-SE', {
    timeZone: ctx.org.timeZone,
    dateStyle: 'short',
    timeStyle: 'medium',
  }).format(date);
