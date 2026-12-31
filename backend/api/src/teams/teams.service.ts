import {
  type AdminTeam,
  type CreateTeamInput,
  type MyTeam,
  normalizeCode,
  type PersonCard,
  plural,
  type TeamCard,
  type TeamDetail,
} from '@innovaverso/contracts';
import { Injectable } from '@nestjs/common';
import { and, asc, desc, eq, isNull, sql } from 'drizzle-orm';
import { audit } from '../core/audit.js';
import { type OrgContext, staff, type TeamRow } from '../core/context.js';
import { Database, type Tx } from '../core/database.js';
import { ApiError, badField, conflict, forbidden, isDuplicate, notFound } from '../core/errors.js';
import { Limits } from '../core/limits.js';
import { LiveBus } from '../core/live-bus.js';
import { newCode } from '../core/secrets.js';
import {
  awards,
  challenges,
  hintUnlocks,
  memberships,
  participants,
  solves,
  submissions,
  teams,
} from '../database/schema.js';
import { frozenAt, requireNotEnded } from '../events/event-view.js';
import type { Score } from '../scoreboard/score.js';
import { ScoreboardService } from '../scoreboard/scoreboard.service.js';
import { createTeam } from './create-team.js';

@Injectable()
export class TeamsService {
  constructor(
    private readonly db: Database,
    private readonly scoreboard: ScoreboardService,
    private readonly live: LiveBus,
    private readonly limits: Limits,
  ) {}

  async list(ctx: OrgContext): Promise<TeamCard[]> {
    const { teams: ranking } = await this.scoreboard.score(ctx, false);
    const members = await this.db.org(ctx.org.id, (tx) =>
      tx
        .select({ teamId: participants.teamId, total: sql<number>`count(*)::int` })
        .from(participants)
        .where(eq(participants.eventId, ctx.event.id))
        .groupBy(participants.teamId),
    );
    const sizes = new Map(members.map((row) => [row.teamId, row.total]));
    return ranking.map((team) => ({
      id: team.id,
      name: team.name,
      division: ctx.divisions.find((division) => division.id === team.divisionId) ?? null,
      members: sizes.get(team.id) ?? 0,
      points: team.points,
      position: team.position,
    }));
  }

  async people(ctx: OrgContext): Promise<PersonCard[]> {
    const rows = await this.db.org(ctx.org.id, (tx) =>
      tx
        .select({ id: participants.id, name: memberships.displayName, teamId: teams.id, team: teams.name })
        .from(participants)
        .innerJoin(memberships, eq(memberships.id, participants.membershipId))
        .leftJoin(teams, eq(teams.id, participants.teamId))
        .where(
          and(
            eq(participants.eventId, ctx.event.id),
            eq(memberships.blocked, false),
            sql`${teams.hidden} is not true`,
          ),
        )
        .orderBy(asc(memberships.displayName)),
    );
    return rows.map(({ id, name, teamId, team }) => ({
      id,
      name,
      team: teamId && team ? { id: teamId, name: team } : null,
    }));
  }

  /** Ficha pública de un equipo; respeta el congelado del marcador. */
  async detail(ctx: OrgContext, id: string): Promise<TeamDetail> {
    const live = staff(ctx) || ctx.participant?.team?.id === id;
    const [ranking, values] = await Promise.all([
      this.scoreboard.score(ctx, false),
      this.scoreboard.score(ctx, live),
    ]);
    return this.db.org(ctx.org.id, async (tx) => {
      const [team] = await tx
        .select()
        .from(teams)
        .where(and(eq(teams.id, id), eq(teams.eventId, ctx.event.id)));
      if (!team || ((team.hidden || team.banned) && !live))
        throw notFound('Ese equipo ya no está disponible.');
      return this.describe(tx, ctx, team, values, ranking, live ? null : frozenAt(ctx.event));
    });
  }

  async mine(ctx: OrgContext): Promise<MyTeam> {
    const team = ctx.participant?.team;
    if (!team) throw notFound('Todavía no tienes equipo.');
    const [ranking, values] = await Promise.all([
      this.scoreboard.score(ctx, false),
      this.scoreboard.score(ctx, true),
    ]);
    return this.db.org(ctx.org.id, async (tx) => {
      const [spent] = await tx
        .select({ total: sql<number>`coalesce(sum(${hintUnlocks.cost}), 0)::int` })
        .from(hintUnlocks)
        .where(eq(hintUnlocks.teamId, team.id));
      return {
        ...(await this.describe(tx, ctx, team, values, ranking, null)),
        joinCode: team.joinCode,
        isCaptain: ctx.participant!.isCaptain,
        hintsCost: spent!.total,
        totalTeams: ranking.teams.length,
      };
    });
  }

  async create(ctx: OrgContext, input: CreateTeamInput): Promise<void> {
    const participant = this.requireFreePerson(ctx);
    await this.db.org(ctx.org.id, async (tx) => {
      const team = await createTeam(tx, ctx, input);
      const moved = await tx
        .update(participants)
        .set({ teamId: team.id, isCaptain: true })
        .where(and(eq(participants.id, participant.id), isNull(participants.teamId)));
      if (moved.rowCount === 0) throw conflict('has_team', 'Ya tienes equipo.');
      await this.live.publish(tx, ctx.org.id, { type: 'scoreboard' });
    });
  }

  async join(ctx: OrgContext, code: string): Promise<void> {
    const participant = this.requireFreePerson(ctx);
    await this.limits.hit(`equipo:${participant.id}`, 20, 15 * 60, 'Demasiados códigos seguidos.');
    await this.db.org(ctx.org.id, async (tx) => {
      const [team] = await tx
        .select()
        .from(teams)
        .where(and(eq(teams.eventId, ctx.event.id), eq(teams.joinCode, normalizeCode(code))))
        .for('update');
      if (!team) throw badField('code', 'Ese código no es de ningún equipo. Pídelo de nuevo a tu equipo.');
      if (team.banned) throw forbidden('banned', 'Ese equipo no admite más personas.');
      const size = await tx.$count(participants, eq(participants.teamId, team.id));
      if (size >= ctx.event.maxTeamSize)
        throw conflict(
          'team_full',
          `Ese equipo ya está completo: admite ${plural(ctx.event.maxTeamSize, 'persona', 'personas')}.`,
        );
      await tx
        .update(participants)
        .set({ teamId: team.id, isCaptain: size === 0 })
        .where(eq(participants.id, participant.id));
    });
  }

  /** Se puede salir hasta que el equipo envía su primera respuesta. */
  async leave(ctx: OrgContext): Promise<void> {
    const team = ctx.participant?.team;
    if (!team || ctx.event.mode === 'individual') throw notFound('Todavía no tienes equipo.');
    await this.db.org(ctx.org.id, async (tx) => {
      if ((await tx.$count(submissions, eq(submissions.teamId, team.id))) > 0)
        throw forbidden(
          'team_started',
          'Tu equipo ya envió respuestas. Para cambiar de equipo, pídelo a la organización.',
        );
      await this.removeFromTeam(tx, ctx.participant!.id, team.id);
      await this.live.publish(tx, ctx.org.id, { type: 'scoreboard' });
    });
  }

  async renewCode(ctx: OrgContext): Promise<{ joinCode: string }> {
    const { team, isCaptain } = ctx.participant ?? {};
    if (!team || !isCaptain)
      throw forbidden('captain_only', 'Solo quien creó el equipo puede cambiar el código.');
    const joinCode = newCode();
    await this.db.org(ctx.org.id, (tx) => tx.update(teams).set({ joinCode }).where(eq(teams.id, team.id)));
    return { joinCode };
  }

  // Administración

  async adminList(ctx: OrgContext): Promise<AdminTeam[]> {
    const score = await this.scoreboard.score(ctx, true);
    return this.db.org(ctx.org.id, async (tx) => {
      const rows = await tx.select().from(teams).where(eq(teams.eventId, ctx.event.id));
      const people = await tx
        .select({
          teamId: participants.teamId,
          id: memberships.id,
          name: memberships.displayName,
          isCaptain: participants.isCaptain,
        })
        .from(participants)
        .innerJoin(memberships, eq(memberships.id, participants.membershipId))
        .where(eq(participants.eventId, ctx.event.id))
        .orderBy(desc(participants.isCaptain), asc(memberships.displayName));
      const extra = await tx
        .select()
        .from(awards)
        .where(eq(awards.eventId, ctx.event.id))
        .orderBy(desc(awards.createdAt));
      const byId = new Map(rows.map((row) => [row.id, row]));
      return [...score.teams, ...score.unranked].flatMap((scored) => {
        const team = byId.get(scored.id);
        if (!team) return [];
        return {
          id: team.id,
          name: team.name,
          division: ctx.divisions.find((division) => division.id === team.divisionId) ?? null,
          members: people
            .filter((person) => person.teamId === team.id)
            .map(({ id, name, isCaptain }) => ({ id, name, isCaptain })),
          points: scored.points,
          position: scored.position,
          hidden: team.hidden,
          banned: team.banned,
          joinCode: team.joinCode,
          awards: extra.filter((award) => award.teamId === team.id).map(awardView),
        };
      });
    });
  }

  async adminUpdate(
    ctx: OrgContext,
    id: string,
    changes: {
      name?: string | undefined;
      divisionId?: string | null | undefined;
      hidden?: boolean | undefined;
      banned?: boolean | undefined;
    },
  ): Promise<void> {
    if (changes.divisionId && !ctx.divisions.some((division) => division.id === changes.divisionId))
      throw badField('divisionId', 'Esa división ya no existe. Elige otra');
    await this.db.org(ctx.org.id, async (tx) => {
      const team = await this.find(tx, ctx, id);
      if (Object.values(changes).every((value) => value === undefined)) return;
      try {
        await tx.update(teams).set(changes).where(eq(teams.id, id));
      } catch (error) {
        if (!isDuplicate(error, 'teams_unique_name')) throw error;
        throw new ApiError(409, 'name_taken', 'Ya hay otro equipo con ese nombre.', {
          name: 'Ya hay otro equipo con ese nombre.',
        });
      }
      await audit(tx, ctx, describeChange(team, changes));
      await this.live.publish(tx, ctx.org.id, { type: 'scoreboard' });
    });
  }

  async award(ctx: OrgContext, id: string, points: number, reason: string): Promise<void> {
    await this.db.org(ctx.org.id, async (tx) => {
      const team = await this.find(tx, ctx, id);
      await tx
        .insert(awards)
        .values({ orgId: ctx.org.id, eventId: ctx.event.id, teamId: id, points, reason });
      const amount = plural(Math.abs(points), 'punto', 'puntos');
      await audit(tx, ctx, `${points > 0 ? 'dio' : 'quitó'} ${amount} a «${team.name}»: ${reason}`);
      await this.live.publish(tx, ctx.org.id, { type: 'scoreboard' });
    });
  }

  async removeAward(ctx: OrgContext, id: string, awardId: string): Promise<void> {
    await this.db.org(ctx.org.id, async (tx) => {
      const team = await this.find(tx, ctx, id);
      const [award] = await tx
        .delete(awards)
        .where(and(eq(awards.id, awardId), eq(awards.teamId, id)))
        .returning();
      if (!award) throw notFound('Esos puntos ya se habían quitado.');
      await audit(
        tx,
        ctx,
        `anuló ${plural(Math.abs(award.points), 'punto', 'puntos')} de «${team.name}» (${award.reason})`,
      );
      await this.live.publish(tx, ctx.org.id, { type: 'scoreboard' });
    });
  }

  /** Saca a una persona de su equipo; si queda vacío y sin puntos, el equipo desaparece. */
  async removeFromTeam(tx: Tx, participantId: string, teamId: string): Promise<void> {
    await tx
      .update(participants)
      .set({ teamId: null, isCaptain: false })
      .where(eq(participants.id, participantId));
    const rest = await tx
      .select()
      .from(participants)
      .where(eq(participants.teamId, teamId))
      .orderBy(asc(participants.createdAt));
    if (rest.length > 0) {
      if (!rest.some((person) => person.isCaptain))
        await tx.update(participants).set({ isCaptain: true }).where(eq(participants.id, rest[0]!.id));
      return;
    }
    const used =
      (await tx.$count(submissions, eq(submissions.teamId, teamId))) +
      (await tx.$count(awards, eq(awards.teamId, teamId)));
    if (used === 0) await tx.delete(teams).where(eq(teams.id, teamId));
  }

  private requireFreePerson(ctx: OrgContext) {
    requireNotEnded(ctx);
    if (ctx.event.mode === 'individual')
      throw forbidden('individual_event', 'En este evento cada persona participa por su cuenta.');
    if (!ctx.participant) throw forbidden('not_enrolled', 'Primero inscríbete en el evento.');
    if (ctx.participant.team) throw conflict('has_team', 'Ya tienes equipo.');
    return ctx.participant;
  }

  private async find(tx: Tx, ctx: OrgContext, id: string): Promise<TeamRow> {
    const [team] = await tx
      .select()
      .from(teams)
      .where(and(eq(teams.id, id), eq(teams.eventId, ctx.event.id)));
    if (!team) throw notFound('Ese equipo ya no existe.');
    return team;
  }

  private async describe(
    tx: Tx,
    ctx: OrgContext,
    team: TeamRow,
    values: Score,
    ranking: Score,
    until: Date | null,
  ): Promise<TeamDetail> {
    const people = await tx
      .select({ id: participants.id, name: memberships.displayName, isCaptain: participants.isCaptain })
      .from(participants)
      .innerJoin(memberships, eq(memberships.id, participants.membershipId))
      .where(eq(participants.teamId, team.id))
      .orderBy(desc(participants.isCaptain), asc(memberships.displayName));
    const solved = await tx
      .select({
        challengeId: challenges.id,
        name: challenges.name,
        category: challenges.category,
        at: solves.createdAt,
        by: memberships.displayName,
      })
      .from(solves)
      .innerJoin(challenges, eq(challenges.id, solves.challengeId))
      .innerJoin(memberships, eq(memberships.id, solves.membershipId))
      .where(and(eq(solves.teamId, team.id), eq(challenges.state, 'visible')))
      .orderBy(desc(solves.createdAt));
    const extra = await tx
      .select()
      .from(awards)
      .where(eq(awards.teamId, team.id))
      .orderBy(desc(awards.createdAt));
    const inTime = (row: { at: Date }) => !until || row.at <= until;
    const own = [...values.teams, ...values.unranked].find((row) => row.id === team.id);
    return {
      id: team.id,
      name: team.name,
      division: ctx.divisions.find((division) => division.id === team.divisionId) ?? null,
      members: people.length,
      points: own?.points ?? 0,
      position: ranking.teams.find((row) => row.id === team.id)?.position ?? null,
      people,
      solves: solved.filter(inTime).map((row) => ({
        ...row,
        points: values.challenges.get(row.challengeId)?.points ?? 0,
        at: row.at.toISOString(),
      })),
      awards: extra.filter((award) => !until || award.createdAt <= until).map(awardView),
    };
  }
}

const awardView = (award: typeof awards.$inferSelect) => ({
  id: award.id,
  points: award.points,
  reason: award.reason,
  at: award.createdAt.toISOString(),
});

function describeChange(
  team: TeamRow,
  changes: { name?: string | undefined; hidden?: boolean | undefined; banned?: boolean | undefined },
): string {
  if (changes.banned !== undefined)
    return changes.banned ? `sancionó al equipo «${team.name}»` : `quitó la sanción al equipo «${team.name}»`;
  if (changes.hidden !== undefined)
    return changes.hidden
      ? `quitó del marcador al equipo «${team.name}»`
      : `volvió a mostrar en el marcador al equipo «${team.name}»`;
  if (changes.name && changes.name !== team.name)
    return `cambió el nombre del equipo «${team.name}» a «${changes.name}»`;
  return `cambió la división del equipo «${team.name}»`;
}
