import { type AdminTeam, type AdminTeamDetail, type FieldValues, plural } from '@innovaverso/contracts';
import { Injectable } from '@nestjs/common';
import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import { audit } from '../core/audit.js';
import type { OrgContext, TeamRow } from '../core/context.js';
import { Database, type Tx } from '../core/database.js';
import { badField, notFound } from '../core/errors.js';
import { LiveBus } from '../core/live-bus.js';
import { awards, memberships, participants, teams } from '../database/schema.js';
import { readDetails } from '../fields/details.js';
import { ScoreboardService, type Snapshot } from '../scoreboard/scoreboard.service.js';
import { awardView } from './award-view.js';
import { checkDivision, createTeam, renameTeam } from './create-team.js';
import { progressOf } from './progress.js';
import { renameMember } from './team-members.js';

interface StateChanges {
  divisionId?: string | null | undefined;
  hidden?: boolean | undefined;
  banned?: boolean | undefined;
}
interface TeamChanges extends StateChanges {
  name?: string | undefined;
  captainId?: string | undefined;
  details?: FieldValues | undefined;
}

@Injectable()
export class AdminTeamsService {
  constructor(
    private readonly db: Database,
    private readonly scoreboard: ScoreboardService,
    private readonly live: LiveBus,
  ) {}

  async list(ctx: OrgContext): Promise<AdminTeam[]> {
    const score = await this.scoreboard.score(ctx, true);
    return this.db.org(ctx.org.id, async (tx) => {
      const rows = await tx.select().from(teams).where(eq(teams.eventId, ctx.event.id));
      return this.view(tx, ctx, rows, score);
    });
  }

  async detail(ctx: OrgContext, id: string): Promise<AdminTeamDetail> {
    const score = await this.scoreboard.score(ctx, true);
    return this.db.org(ctx.org.id, async (tx) => {
      const [team] = await this.find(tx, ctx, [id]);
      const [view] = await this.view(tx, ctx, [team!], score);
      return {
        ...view!,
        details: team!.details,
        progress: await progressOf(tx, ctx, score, { teamId: id }, team!.divisionId),
      };
    });
  }

  async create(
    ctx: OrgContext,
    input: { name: string; divisionId: string | null; details?: FieldValues | undefined },
  ): Promise<{ id: string }> {
    const details = readDetails(ctx.fields.team, input.details, { allowMissing: true });
    return this.change(ctx, async (tx) => {
      const team = await createTeam(tx, ctx, { ...input, details }, { needsDivision: false });
      await audit(tx, ctx, `creó el equipo «${team.name}»`);
      return { id: team.id };
    });
  }

  async update(ctx: OrgContext, id: string, changes: TeamChanges): Promise<void> {
    const { name, captainId, details, ...state } = changes;
    checkDivision(ctx, state.divisionId);
    const values = details && readDetails(ctx.fields.team, details, { allowMissing: true });
    await this.change(ctx, async (tx) => {
      const [team] = await this.find(tx, ctx, [id]);
      if (name && name !== team!.name) {
        await this.rename(tx, ctx, team!, name);
        await audit(tx, ctx, `cambió el nombre del equipo «${team!.name}» a «${name}»`);
      }
      if (captainId) await this.setCaptain(tx, ctx, team!, captainId);
      if (values) {
        await tx.update(teams).set({ details: values }).where(eq(teams.id, id));
        await audit(tx, ctx, `cambió los datos del equipo «${team!.name}»`);
      }
      await this.updateState(tx, ctx, [team!], state);
    });
  }

  /** Lo mismo para varios equipos: todos o ninguno. */
  async updateMany(ctx: OrgContext, ids: string[], changes: StateChanges): Promise<void> {
    checkDivision(ctx, changes.divisionId);
    await this.change(ctx, async (tx) => this.updateState(tx, ctx, await this.find(tx, ctx, ids), changes));
  }

  /**
   * Borra equipos con sus respuestas y sus puntos. Sus personas siguen inscritas, sin equipo; en un
   * evento individual salen del evento. Nadie pierde su cuenta.
   */
  async remove(ctx: OrgContext, ids: string[]): Promise<void> {
    await this.change(ctx, async (tx) => {
      const rows = await this.find(tx, ctx, ids);
      const members = inArray(participants.teamId, ids);
      if (ctx.event.mode === 'individual') await tx.delete(participants).where(members);
      else await tx.update(participants).set({ teamId: null, isCaptain: false }).where(members);
      await tx.delete(teams).where(inArray(teams.id, ids));
      await audit(
        tx,
        ctx,
        rows.length === 1 ? `borró el equipo «${rows[0]!.name}»` : `borró ${rows.length} equipos`,
      );
    });
  }

  async award(ctx: OrgContext, id: string, points: number, reason: string): Promise<void> {
    await this.change(ctx, async (tx) => {
      const [team] = await this.find(tx, ctx, [id]);
      await tx
        .insert(awards)
        .values({ orgId: ctx.org.id, eventId: ctx.event.id, teamId: id, points, reason });
      const amount = plural(Math.abs(points), 'punto', 'puntos');
      await audit(tx, ctx, `${points > 0 ? 'dio' : 'quitó'} ${amount} a «${team!.name}»: ${reason}`);
    });
  }

  async removeAward(ctx: OrgContext, id: string, awardId: string): Promise<void> {
    await this.change(ctx, async (tx) => {
      const [team] = await this.find(tx, ctx, [id]);
      const [award] = await tx
        .delete(awards)
        .where(and(eq(awards.id, awardId), eq(awards.teamId, id)))
        .returning();
      if (!award) throw notFound('Esos puntos ya se habían quitado.');
      await audit(
        tx,
        ctx,
        `anuló ${plural(Math.abs(award.points), 'punto', 'puntos')} de «${team!.name}» (${award.reason})`,
      );
    });
  }

  private change<T>(ctx: OrgContext, work: (tx: Tx) => Promise<T>): Promise<T> {
    return this.db.org(ctx.org.id, async (tx) => {
      const result = await work(tx);
      await this.live.publish(tx, ctx.org.id, { type: 'scoreboard' });
      return result;
    });
  }

  private async updateState(tx: Tx, ctx: OrgContext, rows: TeamRow[], changes: StateChanges) {
    const { divisionId, hidden, banned } = changes;
    if (divisionId === undefined && hidden === undefined && banned === undefined) return;
    await tx
      .update(teams)
      .set({ divisionId, hidden, banned })
      .where(
        inArray(
          teams.id,
          rows.map((row) => row.id),
        ),
      );
    const whom = rows.length === 1 ? `al equipo «${rows[0]!.name}»` : `a ${rows.length} equipos`;
    if (banned !== undefined) await audit(tx, ctx, `${banned ? 'sancionó' : 'quitó la sanción'} ${whom}`);
    if (hidden !== undefined)
      await audit(tx, ctx, `${hidden ? 'quitó del marcador' : 'volvió a mostrar en el marcador'} ${whom}`);
    if (divisionId !== undefined) {
      const division = ctx.divisions.find((item) => item.id === divisionId);
      await audit(tx, ctx, `${division ? `puso en «${division.name}»` : 'dejó sin división'} ${whom}`);
    }
  }

  /** En un evento individual, el equipo lleva el nombre de su única persona: cambian a la vez. */
  private async rename(tx: Tx, ctx: OrgContext, team: TeamRow, name: string): Promise<void> {
    if (ctx.event.mode !== 'individual') return renameTeam(tx, team.id, name);
    const [person] = await tx
      .select({ id: participants.membershipId })
      .from(participants)
      .where(eq(participants.teamId, team.id));
    if (person) await renameMember(tx, ctx, person.id, name, 'name');
  }

  private async setCaptain(tx: Tx, ctx: OrgContext, team: TeamRow, membershipId: string): Promise<void> {
    const members = await tx
      .select({ id: memberships.id, name: memberships.displayName })
      .from(participants)
      .innerJoin(memberships, eq(memberships.id, participants.membershipId))
      .where(eq(participants.teamId, team.id));
    const captain = members.find((person) => person.id === membershipId);
    if (!captain) throw badField('captainId', 'Esa persona no está en el equipo.');
    await tx
      .update(participants)
      .set({ isCaptain: sql`${participants.membershipId} = ${membershipId}` })
      .where(eq(participants.teamId, team.id));
    await audit(tx, ctx, `puso a ${captain.name} al frente del equipo «${team.name}»`);
  }

  private async find(tx: Tx, ctx: OrgContext, ids: string[]): Promise<TeamRow[]> {
    const rows = await tx
      .select()
      .from(teams)
      .where(and(inArray(teams.id, ids), eq(teams.eventId, ctx.event.id)));
    if (rows.length < new Set(ids).size)
      throw notFound(ids.length === 1 ? 'Ese equipo ya no existe.' : 'Uno de esos equipos ya no existe.');
    return rows;
  }

  private async view(tx: Tx, ctx: OrgContext, rows: TeamRow[], score: Snapshot): Promise<AdminTeam[]> {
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
    const ranking = [...score.teams, ...score.unranked];
    const places = new Map(ranking.map((team, place) => [team.id, { ...team, place }]));
    const placeOf = (team: TeamRow) => places.get(team.id)?.place ?? ranking.length;
    return rows
      .toSorted((a, b) => placeOf(a) - placeOf(b))
      .map((team) => ({
        id: team.id,
        name: team.name,
        division: ctx.divisions.find((division) => division.id === team.divisionId) ?? null,
        members: people
          .filter((person) => person.teamId === team.id)
          .map(({ id, name, isCaptain }) => ({ id, name, isCaptain })),
        points: places.get(team.id)?.points ?? 0,
        position: places.get(team.id)?.position ?? null,
        hidden: team.hidden,
        banned: team.banned,
        joinCode: team.joinCode,
        awards: extra.filter((award) => award.teamId === team.id).map(awardView),
      }));
  }
}
