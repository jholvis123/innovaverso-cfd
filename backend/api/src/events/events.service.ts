import type { AdminEvent, CopyEvent, EventListItem, EventSettingsInput } from '@innovaverso/contracts';
import { Injectable } from '@nestjs/common';
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { audit } from '../core/audit.js';
import type { EventRow, OrgContext } from '../core/context.js';
import { Database, type Tx } from '../core/database.js';
import { Directory } from '../core/directory.js';
import { conflict, notFound } from '../core/errors.js';
import { LiveBus } from '../core/live-bus.js';
import { newCode } from '../core/secrets.js';
import {
  challengeAnswers,
  challengeFiles,
  challengeHints,
  challengeNotes,
  challengeRequirements,
  challenges,
  divisions,
  events,
  moduleDivisions,
  modules,
  participants,
  teams,
} from '../database/schema.js';
import { adminEvent } from './event-view.js';

@Injectable()
export class EventsService {
  constructor(
    private readonly db: Database,
    private readonly live: LiveBus,
    private readonly directory: Directory,
  ) {}

  current = (ctx: OrgContext): AdminEvent => adminEvent(ctx.event, ctx.divisions);

  async update(ctx: OrgContext, input: EventSettingsInput): Promise<void> {
    await this.change(ctx, 'cambió los ajustes del evento', async (tx) => {
      if (input.mode !== ctx.event.mode && (await this.hasEntries(tx, ctx.event.id)))
        throw conflict(
          'mode_locked',
          'Ya hay participantes inscritos, así que no se puede cambiar entre individual y por equipos.',
        );
      await tx
        .update(events)
        .set({
          name: input.name,
          description: input.description,
          mode: input.mode,
          registration: input.registration,
          maxTeamSize: input.maxTeamSize,
          maxPeople: input.maxPeople,
          maxTeams: input.maxTeams,
          emailDomains: input.emailDomains,
          teamCreation: input.teamCreation,
          nameChanges: input.nameChanges,
          startsAt: new Date(input.startsAt),
          endsAt: new Date(input.endsAt),
          freezeAt: input.freezeAt ? new Date(input.freezeAt) : null,
          showSubmissions: input.showSubmissions,
          retryMinutes: input.retryMinutes,
          ratings: input.ratings,
          answerPrefix: input.answerPrefix,
          publicScoreboard: input.publicScoreboard,
        })
        .where(eq(events.id, ctx.event.id));
      await this.saveDivisions(tx, ctx, input.divisions);
    });
  }

  setPaused(ctx: OrgContext, paused: boolean): Promise<void> {
    return this.change(ctx, paused ? 'puso los envíos en pausa' : 'reanudó los envíos', async (tx) => {
      await tx.update(events).set({ paused }).where(eq(events.id, ctx.event.id));
    });
  }

  /** Descongela el marcador para mostrar los resultados finales. */
  unfreeze(ctx: OrgContext): Promise<void> {
    return this.change(ctx, 'descongeló el marcador', async (tx) => {
      await tx.update(events).set({ freezeAt: null }).where(eq(events.id, ctx.event.id));
    });
  }

  async renewCode(ctx: OrgContext): Promise<{ joinCode: string }> {
    const joinCode = newCode();
    await this.change(ctx, 'cambió el código de acceso', async (tx) => {
      await tx.update(events).set({ joinCode }).where(eq(events.id, ctx.event.id));
    });
    return { joinCode };
  }

  list(ctx: OrgContext): Promise<EventListItem[]> {
    return this.db.org(ctx.org.id, async (tx) => {
      const rows = await tx
        .select({
          event: events,
          challenges: tx.$count(challenges, eq(challenges.eventId, events.id)),
          teams: tx.$count(teams, eq(teams.eventId, events.id)),
          people: tx.$count(participants, eq(participants.eventId, events.id)),
        })
        .from(events)
        .orderBy(desc(events.startsAt));
      return rows.map(({ event, ...counts }) => ({
        id: event.id,
        name: event.name,
        startsAt: event.startsAt.toISOString(),
        endsAt: event.endsAt.toISOString(),
        mode: event.mode,
        registration: event.registration,
        isCurrent: event.isCurrent,
        ...counts,
      }));
    });
  }

  /** Crea otro evento con las mismas reglas y lo muestra en la página. El anterior se conserva. */
  create(ctx: OrgContext, input: CopyEvent): Promise<void> {
    return this.change(ctx, `creó el evento «${input.name}»`, async (tx) => {
      const { id: _, createdAt: __, ...rules } = ctx.event;
      await tx.update(events).set({ isCurrent: false }).where(eq(events.id, ctx.event.id));
      const [event] = await tx
        .insert(events)
        .values({
          ...rules,
          name: input.name,
          startsAt: new Date(input.startsAt),
          endsAt: new Date(input.endsAt),
          freezeAt: null,
          paused: false,
          joinCode: newCode(),
          isCurrent: true,
        })
        .returning();
      const newDivisions = new Map<string, string>();
      for (const [position, { id, name }] of ctx.divisions.entries()) {
        const [copy] = await tx
          .insert(divisions)
          .values({ orgId: ctx.org.id, eventId: event!.id, name, position })
          .returning({ id: divisions.id });
        newDivisions.set(id, copy!.id);
      }
      if (input.copyChallenges) await this.copyChallenges(tx, ctx, event!, newDivisions);
      if (input.copyPeople) await this.copyPeople(tx, ctx, event!.id, newDivisions);
    });
  }

  activate(ctx: OrgContext, id: string): Promise<void> {
    return this.change(ctx, 'cambió el evento que muestra la página', async (tx) => {
      await tx.update(events).set({ isCurrent: false }).where(eq(events.isCurrent, true));
      const updated = await tx.update(events).set({ isCurrent: true }).where(eq(events.id, id));
      if (updated.rowCount === 0) throw notFound('Ese evento ya no existe.');
    });
  }

  private async change(ctx: OrgContext, summary: string, work: (tx: Tx) => Promise<void>): Promise<void> {
    await this.db.org(ctx.org.id, async (tx) => {
      await work(tx);
      await audit(tx, ctx, summary);
      await this.live.publish(tx, ctx.org.id, { type: 'event' });
    });
    await this.directory.forget(ctx.org.id);
  }

  private async saveDivisions(
    tx: Tx,
    ctx: OrgContext,
    list: { id?: string | undefined; name: string }[],
  ): Promise<void> {
    const kept = new Set(list.map((item) => item.id));
    const removed = ctx.divisions.filter((division) => !kept.has(division.id)).map((division) => division.id);
    if (removed.length > 0) {
      await tx.update(teams).set({ divisionId: null }).where(inArray(teams.divisionId, removed));
      await tx.delete(divisions).where(inArray(divisions.id, removed));
    }
    for (const [position, { id, name }] of list.entries()) {
      if (id)
        await tx
          .update(divisions)
          .set({ name, position })
          .where(and(eq(divisions.id, id), eq(divisions.eventId, ctx.event.id)));
      else await tx.insert(divisions).values({ orgId: ctx.org.id, eventId: ctx.event.id, name, position });
    }
  }

  private async hasEntries(tx: Tx, eventId: string): Promise<boolean> {
    const count =
      (await tx.$count(teams, eq(teams.eventId, eventId))) +
      (await tx.$count(participants, eq(participants.eventId, eventId)));
    return count > 0;
  }

  /** Inscribe a las mismas personas con los mismos equipos. Empiezan sin puntos ni sanciones. */
  private async copyPeople(
    tx: Tx,
    ctx: OrgContext,
    eventId: string,
    newDivisions: Map<string, string>,
  ): Promise<void> {
    const newTeams = new Map<string, string>();
    for (const team of await tx.select().from(teams).where(eq(teams.eventId, ctx.event.id))) {
      const { orgId, name, divisionId, hidden, details } = team;
      const [copy] = await tx
        .insert(teams)
        .values({
          orgId,
          eventId,
          name,
          hidden,
          details,
          divisionId: divisionId && newDivisions.get(divisionId),
          joinCode: newCode(),
        })
        .returning({ id: teams.id });
      newTeams.set(team.id, copy!.id);
    }
    const people = await tx.select().from(participants).where(eq(participants.eventId, ctx.event.id));
    if (people.length > 0)
      await tx.insert(participants).values(
        people.map(({ orgId, membershipId, isCaptain, teamId }) => ({
          orgId,
          eventId,
          membershipId,
          isCaptain,
          teamId: teamId && newTeams.get(teamId),
        })),
      );
  }

  /** Copia los módulos, con las mismas divisiones del evento nuevo. */
  private async copyModules(
    tx: Tx,
    ctx: OrgContext,
    eventId: string,
    newDivisions: Map<string, string>,
  ): Promise<Map<string, string>> {
    const newModules = new Map<string, string>();
    for (const { id, ...row } of await tx.select().from(modules).where(eq(modules.eventId, ctx.event.id))) {
      const [copy] = await tx
        .insert(modules)
        .values({ ...row, eventId })
        .returning({ id: modules.id });
      newModules.set(id, copy!.id);
    }
    const links = await tx.select().from(moduleDivisions).where(eq(moduleDivisions.eventId, ctx.event.id));
    if (links.length > 0)
      await tx.insert(moduleDivisions).values(
        links.map(({ orgId, moduleId, divisionId }) => ({
          orgId,
          eventId,
          moduleId: newModules.get(moduleId)!,
          divisionId: newDivisions.get(divisionId)!,
        })),
      );
    return newModules;
  }

  /**
   * Copia los retos con todo lo que llevan; no copia los envíos, los puntos ni las opiniones. Los
   * programados guardan la misma distancia con el comienzo del evento.
   */
  private async copyChallenges(
    tx: Tx,
    ctx: OrgContext,
    { id: eventId, startsAt }: EventRow,
    newDivisions: Map<string, string>,
  ): Promise<void> {
    const newModules = await this.copyModules(tx, ctx, eventId, newDivisions);
    const shift = startsAt.getTime() - ctx.event.startsAt.getTime();
    const rows = await tx.select().from(challenges).where(eq(challenges.eventId, ctx.event.id));
    const newIds = new Map<string, string>();
    for (const { id, createdAt: _, updatedAt: __, moduleId, nextId: ___, publishAt, ...row } of rows) {
      const [copy] = await tx
        .insert(challenges)
        .values({
          ...row,
          eventId,
          moduleId: moduleId && newModules.get(moduleId),
          publishAt: publishAt && new Date(publishAt.getTime() + shift),
        })
        .returning({ id: challenges.id });
      newIds.set(id, copy!.id);
    }
    const oldIds = [...newIds.keys()];
    if (oldIds.length === 0) return;
    for (const { id, nextId } of rows)
      if (nextId)
        await tx
          .update(challenges)
          .set({ nextId: newIds.get(nextId)! })
          .where(eq(challenges.id, newIds.get(id)!));
    const target = <T extends { challengeId: string }>(row: T) => ({
      ...row,
      id: sql`uuidv7()` as never,
      challengeId: newIds.get(row.challengeId)!,
    });

    const answers = await tx
      .select()
      .from(challengeAnswers)
      .where(inArray(challengeAnswers.challengeId, oldIds));
    if (answers.length > 0) await tx.insert(challengeAnswers).values(answers.map(target));
    const hints = await tx.select().from(challengeHints).where(inArray(challengeHints.challengeId, oldIds));
    if (hints.length > 0) await tx.insert(challengeHints).values(hints.map(target));
    const notes = await tx.select().from(challengeNotes).where(inArray(challengeNotes.challengeId, oldIds));
    if (notes.length > 0) await tx.insert(challengeNotes).values(notes.map(target));
    // Las copias comparten el archivo guardado: su contenido nunca cambia.
    const files = await tx.select().from(challengeFiles).where(inArray(challengeFiles.challengeId, oldIds));
    if (files.length > 0) await tx.insert(challengeFiles).values(files.map(target));
    const links = await tx
      .select()
      .from(challengeRequirements)
      .where(inArray(challengeRequirements.challengeId, oldIds));
    if (links.length > 0)
      await tx.insert(challengeRequirements).values(
        links.map((link) => ({
          ...link,
          challengeId: newIds.get(link.challengeId)!,
          requiredId: newIds.get(link.requiredId)!,
        })),
      );
  }
}
