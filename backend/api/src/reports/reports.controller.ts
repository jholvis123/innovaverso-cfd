import {
  type ActivityRow,
  idSchema,
  matrixQuerySchema,
  type Overview,
  type Page,
  pageQuerySchema,
  type Report,
  type SolveMatrix,
  submissionResultLabels,
} from '@innovaverso/contracts';
import { Controller, Get, Header, HttpCode, Param, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { asc, desc, eq, ilike, or } from 'drizzle-orm';
import type { z } from 'zod';
import { Access } from '../core/access.js';
import { Org, type OrgContext } from '../core/context.js';
import { Database } from '../core/database.js';
import { auditLog, memberships, participants } from '../database/schema.js';
import { ScoreboardService } from '../scoreboard/scoreboard.service.js';
import { listSubmissions } from '../submissions/list-submissions.js';
import { toCsv } from './csv.js';
import { OverviewService } from './overview.service.js';
import { ReportService } from './report.service.js';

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
    private readonly reports: ReportService,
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
  report(@Org() ctx: OrgContext): Promise<Report> {
    return this.reports.report(ctx);
  }

  @Get('report/matrix')
  matrix(
    @Org() ctx: OrgContext,
    @Query({ schema: matrixQuerySchema }) query: z.output<typeof matrixQuerySchema>,
  ): Promise<SolveMatrix> {
    return this.reports.matrix(ctx, query);
  }

  /** Lo que ganó con cada reto: vacío si no respondió y cero si no acertó. */
  @Get('report/matrix.csv')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="quien-resolvio-que.csv"')
  @Header('Cache-Control', 'private, no-store')
  async matrixCsv(@Org() ctx: OrgContext): Promise<string> {
    const { challenges, teams } = await this.reports.matrix(ctx, { all: true });
    return toCsv(
      [teamTitle(ctx), 'División', 'Puntos', ...challenges.map((challenge) => challenge.name)],
      teams.map((team) => [
        team.name,
        divisionName(ctx, team.divisionId),
        team.points,
        ...team.results.map((result, index) => {
          if (result === 'solved') return challenges[index]!.points;
          return result === 'tried' ? 0 : '';
        }),
      ]),
    );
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
      ['Puesto', teamTitle(ctx), 'División', 'Personas', 'Puntos', 'Retos resueltos', 'Último acierto'],
      score.teams.map((team) => [
        team.position ?? '',
        team.name,
        divisionName(ctx, team.divisionId),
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
      listSubmissions(tx, { eventId: ctx.event.id }, maxExport),
    );
    return toCsv(
      ['Fecha', teamTitle(ctx), 'Persona', 'Reto', 'Respuesta', 'Resultado', 'Corregida por', 'Respuesta de'],
      rows.map((row) => [
        localTime(ctx, new Date(row.at)),
        row.team.name,
        row.person,
        row.challenge.name,
        row.answer,
        submissionResultLabels[row.result],
        row.reviewer ?? '',
        row.sharedFrom ?? '',
      ]),
    );
  }
}

const teamTitle = (ctx: OrgContext) => (ctx.event.mode === 'teams' ? 'Equipo' : 'Participante');
const divisionName = (ctx: OrgContext, id: string | null) =>
  ctx.divisions.find((division) => division.id === id)?.name ?? '';

/** Fecha en la zona horaria de la organización, en un formato que las hojas de cálculo reconocen. */
const localTime = (ctx: OrgContext, date: Date): string =>
  new Intl.DateTimeFormat('sv-SE', {
    timeZone: ctx.org.timeZone,
    dateStyle: 'short',
    timeStyle: 'medium',
  }).format(date);
