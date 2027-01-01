import {
  type ChallengeModule,
  type Difficulty,
  eventPhase,
  type Scoreboard,
  type ScoreboardTeam,
} from '@innovaverso/contracts';
import { Injectable } from '@nestjs/common';
import { and, asc, eq, sql } from 'drizzle-orm';
import { listModules } from '../challenges/modules.js';
import { isPublished, partSeenBy } from '../challenges/visibility.js';
import type { OrgContext } from '../core/context.js';
import { Database, type Tx } from '../core/database.js';
import { LiveBus } from '../core/live-bus.js';
import { awards, challengeRequirements, challenges, hintUnlocks, solves, teams } from '../database/schema.js';
import { frozenAt } from '../events/event-view.js';
import { isRanked } from './ranked.js';
import { computeScore, type Score } from './score.js';

type ChallengeInfo = {
  id: string;
  name: string;
  category: string;
  difficulty: Difficulty;
  moduleId: string | null;
  tags: string[];
  /** Retos que hay que resolver antes. Uno oculto no cuenta: nadie podría cumplirlo. */
  requires: string[];
};
export type Snapshot = Score & {
  /** Los retos que ya se ven, en el orden en que aparecen. */
  list: ChallengeInfo[];
  modules: ChallengeModule[];
  /** La organización eligió el orden. */
  ordered: boolean;
  /** Los programados, del más próximo al más lejano. */
  upcoming: { at: Date; moduleId: string | null }[];
};
type Entries = Map<string, { expires: number; snapshot: Promise<Snapshot> }>;

/** Plazo máximo de un cálculo guardado, por si se pierde algún aviso de cambio. */
const lifetime = 15_000;

/** Marcador de cada evento, calculado una vez y recordado hasta que algo cambia en ese evento. */
@Injectable()
export class ScoreboardService {
  private readonly cache = new Map<string, Entries>();

  constructor(
    private readonly db: Database,
    live: LiveBus,
  ) {
    live.messages.subscribe(({ orgId, message }) => {
      if (message.type !== 'announcement') this.cache.delete(orgId);
    });
  }

  /** `live` ignora el congelado: solo lo usa el equipo organizador y los puntos del propio equipo. */
  score(ctx: OrgContext, live: boolean): Promise<Snapshot> {
    const until = live ? null : frozenAt(ctx.event);
    const key = `${ctx.event.id}:${until?.getTime() ?? 'live'}`;
    const entries: Entries = this.cache.get(ctx.org.id) ?? new Map();
    this.cache.set(ctx.org.id, entries);
    const known = entries.get(key);
    if (known && known.expires > Date.now()) return known.snapshot;
    if (this.cache.size > 500) this.cache.clear();
    const entry = { expires: Date.now() + lifetime, snapshot: this.compute(ctx, until) };
    entries.set(key, entry);
    entry.snapshot.then(
      ({ upcoming: [next] }) => {
        // Cuando aparece un reto programado, lo calculado ya no vale.
        if (next) entry.expires = Math.min(entry.expires, next.at.getTime());
      },
      () => entries.delete(key),
    );
    return entry.snapshot;
  }

  /** Puntos reales de un equipo en este momento, dentro de la transacción de quien pregunta. */
  async pointsOf(tx: Tx, values: Score['challenges'], teamId: string): Promise<number> {
    const solved = await tx.select({ id: solves.challengeId }).from(solves).where(eq(solves.teamId, teamId));
    const [extra] = await tx
      .select({
        awards: sql<number>`coalesce((select sum(points) from awards where team_id = ${teamId}), 0)::int`,
        hints: sql<number>`coalesce((select sum(cost) from hint_unlocks where team_id = ${teamId}), 0)::int`,
      })
      .from(sql`(select 1) as fila`);
    return (
      solved.reduce((total, { id }) => total + (values.get(id)?.points ?? 0), 0) +
      extra!.awards -
      extra!.hints
    );
  }

  async scoreboard(ctx: OrgContext, live: boolean): Promise<Scoreboard> {
    const snapshot = await this.score(ctx, live);
    const { list } = partSeenBy(ctx, snapshot);
    const shown = new Set(list.map((challenge) => challenge.id));
    const names = [...new Set(list.map((challenge) => challenge.category))];
    return {
      event: {
        id: ctx.event.id,
        name: ctx.event.name,
        phase: eventPhase(ctx.event),
        startsAt: ctx.event.startsAt.toISOString(),
        endsAt: ctx.event.endsAt.toISOString(),
      },
      frozenAt: live ? null : (frozenAt(ctx.event)?.toISOString() ?? null),
      divisions: ctx.divisions,
      categories: names.map((name) => ({
        name,
        challenges: list.filter((item) => item.category === name).map(({ id, name }) => ({ id, name })),
      })),
      teams: snapshot.teams.map((team) => ({ ...team, solved: team.solved.filter((id) => shown.has(id)) })),
      timeline: snapshot.timeline,
      now: new Date().toISOString(),
    };
  }

  private compute(ctx: OrgContext, until: Date | null): Promise<Snapshot> {
    const eventId = ctx.event.id;
    return this.db.org(ctx.org.id, async (tx) => {
      const rows = await tx
        .select({
          id: challenges.id,
          name: challenges.name,
          category: challenges.category,
          difficulty: challenges.difficulty,
          moduleId: challenges.moduleId,
          tags: challenges.tags,
          scoring: challenges.scoring,
          points: challenges.points,
          minPoints: challenges.minPoints,
          decay: challenges.decay,
          position: challenges.position,
          publishAt: challenges.publishAt,
          isOut: sql<boolean>`${isPublished}`,
        })
        .from(challenges)
        .where(and(eq(challenges.eventId, eventId), eq(challenges.state, 'visible')))
        // Los que no tienen un lugar elegido van detrás.
        .orderBy(asc(challenges.position), asc(challenges.points), asc(challenges.name));
      const list = rows.filter((row) => row.isOut);
      const requirements = await tx
        .select({ id: challengeRequirements.challengeId, requiredId: challengeRequirements.requiredId })
        .from(challengeRequirements)
        .innerJoin(challenges, eq(challenges.id, challengeRequirements.requiredId))
        .where(and(eq(challenges.eventId, eventId), isPublished));
      const score = computeScore({
        until,
        challenges: list,
        teams: await tx
          .select({
            id: teams.id,
            name: teams.name,
            divisionId: teams.divisionId,
            ranked: sql<boolean>`${isRanked}`,
          })
          .from(teams)
          .where(eq(teams.eventId, eventId)),
        solves: await tx
          .select({ challengeId: solves.challengeId, teamId: solves.teamId, createdAt: solves.createdAt })
          .from(solves)
          .where(eq(solves.eventId, eventId)),
        awards: await tx
          .select({ teamId: awards.teamId, points: awards.points, createdAt: awards.createdAt })
          .from(awards)
          .where(eq(awards.eventId, eventId)),
        unlocks: await tx
          .select({ teamId: hintUnlocks.teamId, cost: hintUnlocks.cost, createdAt: hintUnlocks.createdAt })
          .from(hintUnlocks)
          .where(eq(hintUnlocks.eventId, eventId)),
      });
      return {
        ...score,
        list: list.map(({ id, name, category, difficulty, moduleId, tags }) => ({
          id,
          name,
          category,
          difficulty,
          moduleId,
          tags,
          requires: requirements.filter((row) => row.id === id).map((row) => row.requiredId),
        })),
        modules: await listModules(tx, eventId),
        ordered: list.some((row) => row.position !== null),
        upcoming: rows
          .filter((row) => !row.isOut)
          .map(({ publishAt, moduleId }) => ({ at: publishAt!, moduleId }))
          .sort((a, b) => a.at.getTime() - b.at.getTime()),
      };
    });
  }
}

/** Un equipo del marcador, aunque esté oculto o sancionado. */
export const findTeam = (score: Score, id: string | undefined): ScoreboardTeam | undefined =>
  score.teams.find((team) => team.id === id) ?? score.unranked.find((team) => team.id === id);
