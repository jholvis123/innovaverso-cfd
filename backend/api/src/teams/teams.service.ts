import {
  type MyTeam,
  mergeFieldValues,
  normalizeCode,
  type PersonCard,
  type PersonProfile,
  plural,
  type TeamCard,
  type TeamDetail,
} from '@innovaverso/contracts';
import { Injectable } from '@nestjs/common';
import { and, asc, desc, eq, isNull, lte, type SQL, sql } from 'drizzle-orm';
import { canOpen, isPublished } from '../challenges/visibility.js';
import { type OrgContext, staff, type TeamRow } from '../core/context.js';
import { Database, type Tx } from '../core/database.js';
import { badField, conflict, forbidden, notFound } from '../core/errors.js';
import { Limits } from '../core/limits.js';
import { LiveBus } from '../core/live-bus.js';
import { newCode } from '../core/secrets.js';
import {
  awards,
  challenges,
  events,
  hintUnlocks,
  memberships,
  participants,
  solves,
  submissions,
  teams,
} from '../database/schema.js';
import { frozenAt, requireNotEnded } from '../events/event-view.js';
import { publicFacts, readDetails } from '../fields/details.js';
import type { Score } from '../scoreboard/score.js';
import { findTeam, ScoreboardService } from '../scoreboard/scoreboard.service.js';
import { awardView } from './award-view.js';
import { createTeam, renameTeam } from './create-team.js';
import { leaveTeam } from './team-members.js';

interface TeamInput {
  name: string;
  divisionId?: string | undefined;
  details?: Record<string, string> | undefined;
}

/** Lo que los participantes ven de los equipos y de las personas, y lo que hacen con el suyo. */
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
            sql`${teams.banned} is not true`,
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

  /** Ficha pública de una persona. Como la de un equipo, respeta el congelado del marcador. */
  async person(ctx: OrgContext, id: string): Promise<PersonProfile> {
    return this.db.org(ctx.org.id, async (tx) => {
      const [row] = await tx
        .select({ participant: participants, member: memberships, team: teams })
        .from(participants)
        .innerJoin(memberships, eq(memberships.id, participants.membershipId))
        .leftJoin(teams, eq(teams.id, participants.teamId))
        .where(and(eq(participants.id, id), eq(participants.eventId, ctx.event.id)));
      const mate = !!row?.team && row.team.id === ctx.participant?.team?.id;
      const live = staff(ctx) || mate || ctx.participant?.id === id;
      const isListed = row && !row.member.blocked && !row.team?.hidden && !row.team?.banned;
      if (!row || !(isListed || live)) throw notFound('Esa persona ya no está disponible.');
      const { challenges: values } = await this.scoreboard.score(ctx, live);
      const until = live ? null : frozenAt(ctx.event);
      const solved = await this.solved(tx, ctx, values, eq(solves.membershipId, row.member.id), until);
      return {
        id,
        name: row.member.displayName,
        team: row.team && { id: row.team.id, name: row.team.name },
        facts: publicFacts(ctx.fields.person, row.member.details),
        ...solved,
        solves: solved.solves.map(({ by: _, ...solve }) => solve),
      };
    });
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
        started: await hasStarted(tx, team.id),
        details: team.details,
      };
    });
  }

  async create(ctx: OrgContext, { name, divisionId, details }: TeamInput): Promise<void> {
    const participant = this.requireFreePerson(ctx);
    const { teamCreation, maxTeams, id: eventId } = ctx.event;
    if (!teamCreation)
      throw forbidden('teams_by_staff', 'En este evento, los equipos los arma la organización.');
    const values = readDetails(ctx.fields.team, details);
    await this.db.org(ctx.org.id, async (tx) => {
      if (maxTeams !== null) {
        // Dos equipos a la vez no pueden ocupar el último lugar.
        await tx.select({ id: events.id }).from(events).where(eq(events.id, eventId)).for('update');
        if ((await tx.$count(teams, eq(teams.eventId, eventId))) >= maxTeams)
          throw conflict(
            'teams_full',
            `Ya están los ${plural(maxTeams, 'equipo', 'equipos')} que admite el evento. Únete a uno con su código.`,
          );
      }
      const team = await createTeam(tx, ctx, { name, divisionId, details: values });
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
    const team = this.requireOwnTeam(ctx);
    await this.changeMembers(ctx, team, (tx) => leaveTeam(tx, ctx.participant!.id, team.id));
  }

  /** Quien encabeza el equipo saca a otra persona. */
  async removeMember(ctx: OrgContext, participantId: string): Promise<void> {
    const team = this.requireCaptain(ctx);
    if (participantId === ctx.participant!.id)
      throw conflict('yourself', 'Para irte tú, usa «Salir del equipo».');
    await this.changeMembers(ctx, team, async (tx) => {
      await this.requireMate(tx, team, participantId);
      await leaveTeam(tx, participantId, team.id);
    });
  }

  /** Deshace el equipo: sus personas siguen inscritas y pueden armar otro. */
  async dissolve(ctx: OrgContext): Promise<void> {
    const team = this.requireCaptain(ctx);
    await this.changeMembers(ctx, team, async (tx) => {
      await tx
        .update(participants)
        .set({ teamId: null, isCaptain: false })
        .where(eq(participants.teamId, team.id));
      await tx.delete(teams).where(eq(teams.id, team.id));
    });
  }

  async update(
    ctx: OrgContext,
    input: {
      name?: string | undefined;
      captainId?: string | undefined;
      details?: Record<string, string> | undefined;
    },
  ): Promise<void> {
    const team = this.requireCaptain(ctx);
    if (input.name && input.name !== team.name && !ctx.event.nameChanges)
      throw forbidden('names_locked', 'La organización no deja cambiar los nombres.');
    const details =
      input.details &&
      readDetails(ctx.fields.team, mergeFieldValues(ctx.fields.team, team.details, input.details));
    await this.db.org(ctx.org.id, async (tx) => {
      if (details) await tx.update(teams).set({ details }).where(eq(teams.id, team.id));
      if (input.name && input.name !== team.name) await renameTeam(tx, team.id, input.name);
      if (input.captainId) {
        await this.requireMate(tx, team, input.captainId);
        await tx
          .update(participants)
          .set({ isCaptain: sql`${participants.id} = ${input.captainId}` })
          .where(eq(participants.teamId, team.id));
      }
      await this.live.publish(tx, ctx.org.id, { type: 'scoreboard' });
    });
  }

  async renewCode(ctx: OrgContext): Promise<{ joinCode: string }> {
    const team = this.requireCaptain(ctx);
    const joinCode = newCode();
    await this.db.org(ctx.org.id, (tx) => tx.update(teams).set({ joinCode }).where(eq(teams.id, team.id)));
    return { joinCode };
  }

  /** Quién forma un equipo solo cambia antes de su primera respuesta, y si no lo armó la organización. */
  private async changeMembers(
    ctx: OrgContext,
    team: TeamRow,
    work: (tx: Tx) => Promise<void>,
  ): Promise<void> {
    if (!ctx.event.teamCreation)
      throw forbidden('teams_by_staff', 'Los equipos los arma la organización. Pídele el cambio.');
    await this.db.org(ctx.org.id, async (tx) => {
      // Bloquea el equipo: nadie se une mientras se deshace.
      await tx.select({ id: teams.id }).from(teams).where(eq(teams.id, team.id)).for('update');
      if (await hasStarted(tx, team.id))
        throw forbidden('team_started', 'Tu equipo ya envió respuestas. Pide el cambio a la organización.');
      await work(tx);
      await this.live.publish(tx, ctx.org.id, { type: 'scoreboard' });
    });
  }

  private requireFreePerson(ctx: OrgContext) {
    requireNotEnded(ctx);
    if (ctx.event.mode === 'individual')
      throw forbidden('individual_event', 'En este evento cada persona participa por su cuenta.');
    if (!ctx.participant) throw forbidden('not_enrolled', 'Primero inscríbete en el evento.');
    if (ctx.participant.team) throw conflict('has_team', 'Ya tienes equipo.');
    return ctx.participant;
  }

  private requireOwnTeam(ctx: OrgContext): TeamRow {
    const team = ctx.participant?.team;
    if (!team || ctx.event.mode === 'individual') throw notFound('Todavía no tienes equipo.');
    return team;
  }

  private requireCaptain(ctx: OrgContext): TeamRow {
    const team = this.requireOwnTeam(ctx);
    if (!ctx.participant!.isCaptain)
      throw forbidden('captain_only', 'Solo quien encabeza el equipo puede hacer este cambio.');
    return team;
  }

  private async requireMate(tx: Tx, team: TeamRow, participantId: string): Promise<void> {
    const found = await tx.$count(
      participants,
      and(eq(participants.id, participantId), eq(participants.teamId, team.id)),
    );
    if (found === 0) throw notFound('Esa persona ya no está en tu equipo.');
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
      .select({
        id: participants.id,
        name: memberships.displayName,
        isCaptain: participants.isCaptain,
        details: memberships.details,
      })
      .from(participants)
      .innerJoin(memberships, eq(memberships.id, participants.membershipId))
      .where(eq(participants.teamId, team.id))
      .orderBy(desc(participants.isCaptain), asc(memberships.displayName));
    const extra = await tx
      .select()
      .from(awards)
      .where(eq(awards.teamId, team.id))
      .orderBy(desc(awards.createdAt));
    const own = await this.solved(tx, ctx, values.challenges, eq(solves.teamId, team.id), until);
    return {
      id: team.id,
      name: team.name,
      division: ctx.divisions.find((division) => division.id === team.divisionId) ?? null,
      members: people.length,
      points: findTeam(values, team.id)?.points ?? 0,
      position: findTeam(ranking, team.id)?.position ?? null,
      // En un evento individual, la ficha del equipo es la de su única persona.
      facts:
        ctx.event.mode === 'individual'
          ? publicFacts(ctx.fields.person, people[0]?.details ?? {})
          : publicFacts(ctx.fields.team, team.details),
      people: people.map(({ details: _, ...person }) => person),
      solves: own.solves,
      otherSolves: own.otherSolves,
      awards: extra.filter((award) => !until || award.createdAt <= until).map(awardView),
    };
  }

  /** Lo que resolvió alguien. De los retos que quien pregunta no ve, solo se dice cuántos son. */
  private async solved(
    tx: Tx,
    ctx: OrgContext,
    values: Score['challenges'],
    who: SQL,
    until: Date | null,
  ): Promise<Pick<TeamDetail, 'solves' | 'otherSolves' | 'points'>> {
    const rows = await tx
      .select({
        challengeId: challenges.id,
        name: challenges.name,
        category: challenges.category,
        at: solves.createdAt,
        by: memberships.displayName,
        isOpen: sql<boolean>`${canOpen(ctx) ?? sql`true`}`,
      })
      .from(solves)
      .innerJoin(challenges, eq(challenges.id, solves.challengeId))
      .innerJoin(memberships, eq(memberships.id, solves.membershipId))
      .where(
        and(
          eq(solves.eventId, ctx.event.id),
          who,
          isPublished,
          until ? lte(solves.createdAt, until) : undefined,
        ),
      )
      .orderBy(desc(solves.createdAt));
    const pointsOf = (id: string) => values.get(id)?.points ?? 0;
    const open = rows.filter((row) => row.isOpen);
    return {
      solves: open.map(({ isOpen: _, ...row }) => ({
        ...row,
        points: pointsOf(row.challengeId),
        at: row.at.toISOString(),
      })),
      otherSolves: rows.length - open.length,
      points: rows.reduce((total, row) => total + pointsOf(row.challengeId), 0),
    };
  }
}

const hasStarted = async (tx: Tx, teamId: string): Promise<boolean> =>
  (await tx.$count(submissions, eq(submissions.teamId, teamId))) > 0;
