import {
  type AnswerResult,
  type AnswerRule,
  type BoardView,
  type ChallengeCard,
  type ChallengeDetail,
  type ChallengeHint,
  type ChallengeSolve,
  challengeValue,
  formatNumber,
  type LiveMessage,
  plural,
  type WebCopy,
} from '@innovaverso/contracts';
import { Injectable } from '@nestjs/common';
import { and, asc, eq, gt, inArray, sql } from 'drizzle-orm';
import { isIncomplete, type OrgContext, staff, type TeamRow } from '../core/context.js';
import { Database, type Tx } from '../core/database.js';
import { forbidden, notFound, tooMany } from '../core/errors.js';
import { LiveBus } from '../core/live-bus.js';
import {
  challengeAnswers,
  challengeFiles,
  challengeHints,
  challengeRequirements,
  challenges,
  hintUnlocks,
  sites,
  solves,
  submissions,
  teams,
} from '../database/schema.js';
import { frozenAt, requireRunning, requireStarted } from '../events/event-view.js';
import { findTeam, ScoreboardService } from '../scoreboard/scoreboard.service.js';
import {
  type ChallengeRow,
  hasCopy,
  hasOwnAnswers,
  type WebChallenge,
  WebCopiesService,
} from '../web-copies/web-copies.service.js';
import { matches } from './answers.js';
import { fileView } from './file-view.js';

type Requirement = ChallengeDetail['requires'][number];

const maxFailuresPerMinute = 10;

/** Todo lo que hace un participante con los retos. */
@Injectable()
export class ChallengesService {
  constructor(
    private readonly db: Database,
    private readonly live: LiveBus,
    private readonly scoreboard: ScoreboardService,
    private readonly copies: WebCopiesService,
  ) {}

  /**
   * La página de retos. Es lo que más se pide: después de cada acierto, todas las personas conectadas la
   * renuevan. Por eso sale entera del cálculo que comparten, sin ninguna consulta propia.
   */
  async board(ctx: OrgContext): Promise<BoardView> {
    if (!staff(ctx)) requireStarted(ctx);
    // Con el marcador congelado, cada equipo sí ve sus propios aciertos y puntos.
    const [ranking, live] = await Promise.all([
      this.scoreboard.score(ctx, false),
      this.scoreboard.score(ctx, true),
    ]);
    const team = ctx.participant?.team;
    const own = findTeam(live, team?.id);
    const solved = new Set(own?.solved);
    const { list, challenges: values } = staff(ctx) ? live : ranking;
    return {
      challenges: list.map(({ id, name, category, difficulty, requires }) => ({
        id,
        name,
        category,
        difficulty,
        points: values.get(id)!.points,
        solveCount: values.get(id)!.solves,
        solved: solved.has(id),
        locked: !staff(ctx) && !solved.has(id) && requires.some((required) => !solved.has(required)),
      })),
      team: team
        ? {
            points: own?.points ?? 0,
            position: findTeam(ranking, team.id)?.position ?? null,
            totalTeams: ranking.teams.length,
          }
        : null,
    };
  }

  async detail(ctx: OrgContext, id: string): Promise<ChallengeDetail> {
    const { challenges: values } = await this.scoreboard.score(ctx, staff(ctx));
    return this.db.org(ctx.org.id, async (tx) => {
      const row = await this.find(tx, ctx, id);
      const teamId = ctx.participant?.team?.id;
      const solved = await this.solvedBy(tx, teamId);
      const requires = (await this.requirements(tx, [id], solved)).get(id) ?? [];
      const card = this.card(ctx, row, values, solved, requires);
      // Un reto bloqueado no adelanta su enunciado, ni siquiera a quien mire la respuesta de la API.
      if (card.locked)
        return {
          ...card,
          requires,
          description: '',
          connectionInfo: '',
          hasWebCopy: false,
          canReset: false,
          files: [],
          hints: [],
          maxAttempts: null,
          attemptsLeft: null,
        };

      const files = await tx
        .select()
        .from(challengeFiles)
        .where(eq(challengeFiles.challengeId, id))
        .orderBy(asc(challengeFiles.name));
      const hints = await tx
        .select({ hint: challengeHints, unlock: hintUnlocks.id })
        .from(challengeHints)
        .leftJoin(
          hintUnlocks,
          and(
            eq(hintUnlocks.hintId, challengeHints.id),
            teamId ? eq(hintUnlocks.teamId, teamId) : sql`false`,
          ),
        )
        .where(eq(challengeHints.challengeId, id))
        .orderBy(asc(challengeHints.position));
      const failures = row.maxAttempts && teamId ? await this.failures(tx, id, teamId) : 0;
      return {
        ...card,
        requires,
        description: row.description,
        connectionInfo: row.connectionInfo,
        hasWebCopy: hasCopy(row),
        // Las plantillas no guardan nada: volver a empezar no cambiaría nada.
        canReset: row.site !== null,
        files: files.map((file) => fileView(ctx, file)),
        hints: hints.map(({ hint, unlock }) => hintView(hint, unlock !== null || staff(ctx))),
        maxAttempts: row.maxAttempts,
        attemptsLeft: row.maxAttempts && Math.max(0, row.maxAttempts - failures),
      };
    });
  }

  async solvesOf(ctx: OrgContext, id: string): Promise<ChallengeSolve[]> {
    const until = staff(ctx) ? null : frozenAt(ctx.event);
    return this.db.org(ctx.org.id, async (tx) => {
      await this.find(tx, ctx, id);
      const rows = await tx
        .select({ teamId: teams.id, team: teams.name, at: solves.createdAt })
        .from(solves)
        .innerJoin(teams, eq(teams.id, solves.teamId))
        .where(and(eq(solves.challengeId, id), eq(teams.hidden, false), eq(teams.banned, false)))
        .orderBy(asc(solves.createdAt));
      return rows
        .filter((row) => !until || row.at <= until)
        .map((row) => ({ ...row, at: row.at.toISOString() }));
    });
  }

  async submit(ctx: OrgContext, id: string, answer: string): Promise<AnswerResult> {
    if (staff(ctx)) return this.tryAnswer(ctx, id, answer);
    requireRunning(ctx);
    const team = requireTeam(ctx);
    return this.db.org(ctx.org.id, async (tx) => {
      const challenge = await this.find(tx, ctx, id);
      // Las respuestas de un equipo a un reto se atienden de una en una.
      await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`${id}:${team.id}`}, 0))`);
      const solved = await this.solvedBy(tx, team.id);
      if (solved.has(id))
        return { result: 'already_solved', message: 'Tu equipo ya resolvió este reto.', attemptsLeft: null };
      const pending = (await this.requirements(tx, [id], solved)).get(id)?.find((item) => !item.solved);
      if (pending) throw forbidden('locked', `Para abrirlo, resuelve antes «${pending.name}».`);
      await this.checkSpeed(tx, team.id);
      const failures = challenge.maxAttempts ? await this.failures(tx, id, team.id) : 0;
      if (challenge.maxAttempts && failures >= challenge.maxAttempts)
        throw forbidden('no_attempts', 'Tu equipo ya usó todos los intentos de este reto.');

      const { correct, rules } = await this.check(tx, ctx, challenge, team.id, answer);
      const [submission] = await tx
        .insert(submissions)
        .values({
          orgId: ctx.org.id,
          eventId: ctx.event.id,
          challengeId: id,
          teamId: team.id,
          membershipId: ctx.member!.id,
          answer,
          correct,
          sharedFromTeamId: correct ? null : await this.findOwner(tx, ctx, challenge, team.id, answer),
        })
        .returning();
      if (correct) return this.reward(tx, ctx, challenge, team, submission!.id);
      const attemptsLeft = challenge.maxAttempts && challenge.maxAttempts - failures - 1;
      return { result: 'incorrect', message: wrongAnswer(ctx, rules, answer, attemptsLeft), attemptsLeft };
    });
  }

  async unlockHint(ctx: OrgContext, id: string, hintId: string): Promise<ChallengeHint> {
    requireRunning(ctx);
    const team = requireTeam(ctx);
    const { challenges: values } = await this.scoreboard.score(ctx, true);
    return this.db.org(ctx.org.id, async (tx) => {
      await this.find(tx, ctx, id);
      await this.requireUnlocked(tx, ctx, id);
      const [hint] = await tx
        .select()
        .from(challengeHints)
        .where(and(eq(challengeHints.id, hintId), eq(challengeHints.challengeId, id)));
      if (!hint) throw notFound();
      // Dos compras a la vez no pueden gastar los mismos puntos.
      await tx.select({ id: teams.id }).from(teams).where(eq(teams.id, team.id)).for('update');
      const [known] = await tx
        .select()
        .from(hintUnlocks)
        .where(and(eq(hintUnlocks.hintId, hintId), eq(hintUnlocks.teamId, team.id)));
      if (known) return hintView(hint, true);
      if (hint.cost > 0) {
        const points = await this.scoreboard.pointsOf(tx, values, team.id);
        if (points < hint.cost)
          throw forbidden(
            'not_enough_points',
            `Esta pista cuesta ${plural(hint.cost, 'punto', 'puntos')} y tu equipo tiene ${formatNumber(points)}.`,
          );
      }
      await tx.insert(hintUnlocks).values({
        orgId: ctx.org.id,
        eventId: ctx.event.id,
        hintId,
        teamId: team.id,
        membershipId: ctx.member!.id,
        cost: hint.cost,
      });
      if (hint.cost > 0) await this.live.publish(tx, ctx.org.id, { type: 'scoreboard' }, team.id);
      return hintView(hint, true);
    });
  }

  async openCopy(ctx: OrgContext, id: string, reset = false): Promise<WebCopy> {
    if (!staff(ctx)) requireRunning(ctx);
    const owner = staff(ctx) ? `prueba:${ctx.member!.id}` : requireTeam(ctx).id;
    const challenge = await this.db.org(ctx.org.id, async (tx) => {
      const row = await this.find(tx, ctx, id);
      if (!hasCopy(row)) throw notFound('Este reto no tiene una página que abrir.');
      if (!staff(ctx)) await this.requireUnlocked(tx, ctx, id);
      return row;
    });
    return this.copies.open(ctx, challenge, owner, reset);
  }

  /** Archivo de un reto que esta persona puede ver. */
  async file(ctx: OrgContext, fileId: string) {
    return this.db.org(ctx.org.id, async (tx) => {
      const [file] = await tx.select().from(challengeFiles).where(eq(challengeFiles.id, fileId));
      if (!file) throw notFound('Ese archivo ya no está disponible.');
      await this.find(tx, ctx, file.challengeId);
      if (!staff(ctx)) await this.requireUnlocked(tx, ctx, file.challengeId);
      return file;
    });
  }

  /** Quien organiza prueba el reto desde la misma pantalla: no suma puntos ni queda en los envíos. */
  private async tryAnswer(ctx: OrgContext, id: string, answer: string): Promise<AnswerResult> {
    return this.db.org(ctx.org.id, async (tx) => {
      const challenge = await this.find(tx, ctx, id);
      const { correct, rules } = await this.check(tx, ctx, challenge, `prueba:${ctx.member!.id}`, answer);
      return correct
        ? {
            result: 'test_correct',
            message: 'Es correcta. Es una prueba: no suma puntos.',
            attemptsLeft: null,
          }
        : { result: 'test_incorrect', message: wrongAnswer(ctx, rules, answer, null), attemptsLeft: null };
    });
  }

  private async find(tx: Tx, ctx: OrgContext, id: string): Promise<WebChallenge> {
    if (!staff(ctx)) requireStarted(ctx);
    const [row] = await tx
      .select({ challenge: challenges, site: sites })
      .from(challenges)
      .leftJoin(sites, eq(sites.id, challenges.siteId))
      .where(and(eq(challenges.id, id), eq(challenges.eventId, ctx.event.id)));
    if (!row || (row.challenge.state !== 'visible' && !staff(ctx)))
      throw notFound('Ese reto ya no está disponible.');
    return { ...row.challenge, site: row.site };
  }

  private card(
    ctx: OrgContext,
    row: ChallengeRow,
    values: Map<string, { points: number; solves: number }>,
    solved: Set<string>,
    requires: Requirement[],
  ): ChallengeCard {
    const value = values.get(row.id);
    return {
      id: row.id,
      name: row.name,
      category: row.category,
      difficulty: row.difficulty,
      points: value?.points ?? challengeValue(row, 0),
      solveCount: value?.solves ?? 0,
      solved: solved.has(row.id),
      locked: !staff(ctx) && !solved.has(row.id) && requires.some((item) => !item.solved),
    };
  }

  private async solvedBy(tx: Tx, teamId: string | undefined): Promise<Set<string>> {
    if (!teamId) return new Set();
    const rows = await tx.select({ id: solves.challengeId }).from(solves).where(eq(solves.teamId, teamId));
    return new Set(rows.map((row) => row.id));
  }

  /** Requisitos de cada reto. Uno oculto no cuenta: nadie podría cumplirlo. */
  private async requirements(
    tx: Tx,
    ids: string[],
    solved: Set<string>,
  ): Promise<Map<string, Requirement[]>> {
    const result = new Map<string, Requirement[]>();
    if (ids.length === 0) return result;
    const rows = await tx
      .select({ challengeId: challengeRequirements.challengeId, id: challenges.id, name: challenges.name })
      .from(challengeRequirements)
      .innerJoin(challenges, eq(challenges.id, challengeRequirements.requiredId))
      .where(and(inArray(challengeRequirements.challengeId, ids), eq(challenges.state, 'visible')))
      .orderBy(asc(challenges.name));
    for (const { challengeId, id, name } of rows)
      result.set(challengeId, [...(result.get(challengeId) ?? []), { id, name, solved: solved.has(id) }]);
    return result;
  }

  private async requireUnlocked(tx: Tx, ctx: OrgContext, id: string): Promise<void> {
    const solved = await this.solvedBy(tx, ctx.participant?.team?.id);
    const pending = (await this.requirements(tx, [id], solved)).get(id)?.find((item) => !item.solved);
    if (pending && !solved.has(id))
      throw forbidden('locked', `Para abrirlo, resuelve antes «${pending.name}».`);
  }

  private async failures(tx: Tx, challengeId: string, teamId: string): Promise<number> {
    return tx.$count(
      submissions,
      and(
        eq(submissions.teamId, teamId),
        eq(submissions.challengeId, challengeId),
        eq(submissions.correct, false),
      ),
    );
  }

  /** Frena a quien prueba respuestas sin parar, en todos los retos a la vez. */
  private async checkSpeed(tx: Tx, teamId: string): Promise<void> {
    const recent = await tx
      .select({ at: submissions.createdAt })
      .from(submissions)
      .where(
        and(
          eq(submissions.teamId, teamId),
          eq(submissions.correct, false),
          gt(submissions.createdAt, sql`now() - interval '1 minute'`),
        ),
      )
      .orderBy(asc(submissions.createdAt));
    if (recent.length < maxFailuresPerMinute) return;
    throw tooMany(
      60 - (Date.now() - recent[0]!.at.getTime()) / 1000,
      `Tu equipo falló ${recent.length} veces en un minuto.`,
    );
  }

  private async check(tx: Tx, ctx: OrgContext, challenge: WebChallenge, owner: string, answer: string) {
    if (hasOwnAnswers(challenge)) {
      const rules: AnswerRule[] = [
        { kind: 'exact', value: this.copies.answerOf(ctx, challenge.id, owner), tolerant: true },
      ];
      return { rules, correct: this.copies.accepts(challenge.id, owner, answer) };
    }
    const rules = await tx
      .select()
      .from(challengeAnswers)
      .where(eq(challengeAnswers.challengeId, challenge.id));
    return { rules, correct: rules.some((rule) => matches(rule, answer)) };
  }

  /** ¿Es la respuesta de otro equipo? Solo se puede saber en los retos web, donde cada uno tiene la suya. */
  private async findOwner(
    tx: Tx,
    ctx: OrgContext,
    challenge: WebChallenge,
    teamId: string,
    answer: string,
  ): Promise<string | null> {
    const secret = hasOwnAnswers(challenge) && /\{([a-z2-7]{20})\}$/i.exec(answer)?.[1]?.toLowerCase();
    if (!secret) return null;
    const others = await tx.select({ id: teams.id }).from(teams).where(eq(teams.eventId, ctx.event.id));
    return (
      others.find(({ id }) => id !== teamId && this.copies.secretOf(challenge.id, id) === secret)?.id ?? null
    );
  }

  private async reward(
    tx: Tx,
    ctx: OrgContext,
    challenge: ChallengeRow,
    team: TeamRow,
    submissionId: string,
  ): Promise<AnswerResult> {
    const [solve] = await tx
      .insert(solves)
      .values({
        orgId: ctx.org.id,
        eventId: ctx.event.id,
        challengeId: challenge.id,
        teamId: team.id,
        membershipId: ctx.member!.id,
        submissionId,
      })
      .onConflictDoNothing()
      .returning();
    if (!solve)
      return { result: 'already_solved', message: 'Tu equipo ya resolvió este reto.', attemptsLeft: null };
    const [count] = await tx
      .select({ total: sql<number>`count(*)::int` })
      .from(solves)
      .innerJoin(teams, eq(teams.id, solves.teamId))
      .where(and(eq(solves.challengeId, challenge.id), eq(teams.hidden, false), eq(teams.banned, false)));
    const total = count!.total;
    // De un equipo oculto solo se dice que algo cambió, no quién acertó.
    const notice: LiveMessage = team.hidden
      ? { type: 'scoreboard' }
      : { type: 'solve', challenge: challenge.name, team: team.name, first: total === 1 };
    await this.live.publish(tx, ctx.org.id, notice, team.id);
    const points = plural(challengeValue(challenge, total), 'punto', 'puntos');
    return {
      result: 'correct',
      message: `Sumas ${points} y enciendes una estrella en ${challenge.category}.`,
      attemptsLeft: null,
    };
  }
}

export function requireTeam(ctx: OrgContext): TeamRow {
  if (!ctx.participant) throw forbidden('not_enrolled', 'Primero inscríbete en el evento.');
  if (isIncomplete(ctx))
    throw forbidden('incomplete', 'Te faltan datos que pide la organización. Complétalos en «Mi cuenta».');
  const { team } = ctx.participant;
  if (!team)
    throw forbidden('team_required', 'Para participar necesitas un equipo. Crea uno o únete con un código.');
  if (team.banned)
    throw forbidden('banned', 'Tu equipo está sancionado y no puede responder. Habla con la organización.');
  return team;
}

const hintView = (hint: typeof challengeHints.$inferSelect, unlocked: boolean): ChallengeHint => ({
  id: hint.id,
  cost: hint.cost,
  unlocked,
  content: unlocked ? hint.content : null,
});

/** Dice qué revisar sin dar pistas sobre la respuesta. */
function wrongAnswer(
  ctx: OrgContext,
  rules: AnswerRule[],
  answer: string,
  attemptsLeft: number | null,
): string {
  const shape = `${ctx.event.answerPrefix}{`;
  const expectsShape =
    rules.length > 0 && rules.every((rule) => rule.kind === 'exact' && rule.value.startsWith(shape));
  const last = attemptsLeft === 0 ? ' Era tu último intento en este reto.' : '';
  if (expectsShape && !/^\w+\{.+\}$/.test(answer))
    return `Falta el formato: la respuesta completa tiene la forma ${shape}...}.${last}`;
  return `No es correcta. ${last || 'Revisa que esté completa y vuelve a intentarlo.'}`.replace('  ', ' ');
}
