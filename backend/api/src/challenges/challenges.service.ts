import {
  type AnswerParts,
  type AnswerResult,
  type AnswerRule,
  type BoardView,
  type ChallengeDetail,
  type ChallengeHint,
  type ChallengeSolve,
  challengeValue,
  eventPhase,
  formatNumber,
  type LiveMessage,
  type OwnSubmission,
  plural,
  type WebCopy,
} from '@innovaverso/contracts';
import { Injectable } from '@nestjs/common';
import { and, asc, eq, gt, isNull, max, sql } from 'drizzle-orm';
import { forMode, type OrgContext, staff, type TeamRow } from '../core/context.js';
import { Database, type Tx } from '../core/database.js';
import { forbidden, notFound, tooMany } from '../core/errors.js';
import { LiveBus } from '../core/live-bus.js';
import {
  challengeFiles,
  challengeHints,
  challengeRatings,
  challenges,
  hintUnlocks,
  solves,
  submissionReviews,
  submissions,
  teams,
} from '../database/schema.js';
import { frozenAt, requireRunning, requireStarted } from '../events/event-view.js';
import { isRanked } from '../scoreboard/ranked.js';
import { findTeam, ScoreboardService } from '../scoreboard/scoreboard.service.js';
import { listSubmissions } from '../submissions/list-submissions.js';
import {
  type ChallengeRow,
  hasCopy,
  hasOwnAnswers,
  type WebChallenge,
  WebCopiesService,
} from '../web-copies/web-copies.service.js';
import { matches } from './answers.js';
import { fileView } from './file-view.js';
import {
  findChallenge,
  isOpenToAll,
  requirementsOf,
  requireTeam,
  requireUnlocked,
  solvedBy,
} from './find-challenge.js';
import { listModules } from './modules.js';
import { countRatings } from './ratings.js';
import {
  asksForMore,
  countParts,
  isComplete,
  lockAnswers,
  membersOf,
  remainingAttempts,
  rightAnswers,
  rulesOf,
} from './solving.js';
import { canOpen, isPublished, partSeenBy } from './visibility.js';

const maxFailuresPerMinute = 10;
const maxOwnSubmissions = 200;

/** Lo que se dice de un reto bloqueado: nada, ni siquiera a quien mire la respuesta de la API. */
const closed = {
  description: '',
  credit: '',
  connectionInfo: '',
  hasWebCopy: false,
  canReset: false,
  files: [],
  hints: [],
  maxAttempts: null,
  attemptsLeft: null,
  retryAt: null,
  solveRule: 'any',
  parts: null,
  solution: null,
  next: null,
  rating: null,
  ratings: null,
} satisfies Partial<ChallengeDetail>;

const alreadySolved = (ctx: OrgContext): AnswerResult => ({
  result: 'already_solved',
  message: forMode(ctx, 'Tu equipo ya resolvió este reto.', 'Ya resolviste este reto.'),
  attemptsLeft: null,
});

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
    const source = staff(ctx) ? live : ranking;
    const { list, modules, upcoming } = partSeenBy(ctx, source);
    const shown = new Set(list.map((challenge) => challenge.id));
    const blocks = (id: string) => shown.has(id) && !solved.has(id);
    return {
      challenges: list.map(({ requires, ...challenge }) => {
        const { points, solves } = source.challenges.get(challenge.id)!;
        const isSolved = solved.has(challenge.id);
        const locked = !isOpenToAll(ctx) && !isSolved && requires.some(blocks);
        return { ...challenge, points, solveCount: solves, solved: isSolved, locked };
      }),
      // Un módulo que todavía no tiene nada que ver no se anuncia.
      modules: modules
        .filter(({ id }) => list.some((challenge) => challenge.moduleId === id))
        .map(({ id, name, description }) => ({ id, name, description })),
      ordered: source.ordered,
      nextAt: upcoming[0]?.at.toISOString() ?? null,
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
      const row = await findChallenge(tx, ctx, id);
      const teamId = ctx.participant?.team?.id;
      const solvedIds = await solvedBy(tx, teamId);
      const solved = solvedIds.has(id);
      const requires = await requirementsOf(tx, ctx, id, solvedIds);
      const value = values.get(id);
      const card = {
        id,
        name: row.name,
        category: row.category,
        difficulty: row.difficulty,
        moduleId: row.moduleId,
        tags: row.tags,
        points: value?.points ?? challengeValue(row, 0),
        solveCount: value?.solves ?? 0,
        solved,
        locked: !isOpenToAll(ctx) && !solved && requires.some((item) => !item.solved),
        requires,
      };
      if (card.locked) return { ...card, ...closed };

      const files = await tx
        .select()
        .from(challengeFiles)
        .where(eq(challengeFiles.challengeId, id))
        .orderBy(asc(challengeFiles.name));
      const parts = await this.partsOf(tx, ctx, row, teamId);
      const { left, retryAt } = await this.attemptsOf(tx, ctx, row, teamId);
      return {
        ...card,
        description: row.description,
        credit: row.credit,
        connectionInfo: row.connectionInfo,
        hasWebCopy: hasCopy(row),
        // Las plantillas no guardan nada: volver a empezar no cambiaría nada.
        canReset: row.site !== null,
        files: files.map((file) => fileView(ctx, file)),
        hints: await this.hintsOf(tx, ctx, row, teamId),
        maxAttempts: row.maxAttempts,
        attemptsLeft: left,
        retryAt: retryAt?.toISOString() ?? null,
        solveRule: parts ? row.solveRule : 'any',
        parts,
        solution: row.solution && canReadSolution(ctx, row, solved) ? row.solution : null,
        next: await this.nextOf(tx, ctx, row),
        rating: await this.ratingOf(tx, ctx, id),
        ratings: ctx.event.ratings === 'public' ? await countRatings(tx, id) : null,
      };
    });
  }

  async solvesOf(ctx: OrgContext, id: string): Promise<ChallengeSolve[]> {
    const until = staff(ctx) ? null : frozenAt(ctx.event);
    return this.db.org(ctx.org.id, async (tx) => {
      await findChallenge(tx, ctx, id);
      const rows = await tx
        .select({ teamId: teams.id, team: teams.name, at: solves.createdAt })
        .from(solves)
        .innerJoin(teams, eq(teams.id, solves.teamId))
        .where(and(eq(solves.challengeId, id), isRanked))
        .orderBy(asc(solves.createdAt));
      return rows
        .filter((row) => !until || row.at <= until)
        .map((row) => ({ ...row, at: row.at.toISOString() }));
    });
  }

  /** Lo que el propio equipo ya respondió en un reto. */
  async submissionsOf(ctx: OrgContext, id: string): Promise<OwnSubmission[]> {
    if (!ctx.event.showSubmissions)
      throw forbidden('submissions_hidden', 'La organización eligió no mostrar las respuestas enviadas.');
    const teamId = requireTeam(ctx).id;
    return this.db.org(ctx.org.id, async (tx) => {
      await findChallenge(tx, ctx, id);
      const filter = { eventId: ctx.event.id, challengeId: id, teamId };
      const rows = await listSubmissions(tx, filter, maxOwnSubmissions);
      return rows.map(({ id, at, person, answer, result }) => ({ id, at, by: person, answer, result }));
    });
  }

  async submit(ctx: OrgContext, id: string, answer: string): Promise<AnswerResult> {
    if (staff(ctx)) return this.tryAnswer(ctx, id, answer);
    requireRunning(ctx);
    const team = requireTeam(ctx);
    return this.db.org(ctx.org.id, async (tx) => {
      const challenge = await findChallenge(tx, ctx, id);
      await lockAnswers(tx, id, team.id);
      const solved = await solvedBy(tx, team.id);
      if (solved.has(id)) return alreadySolved(ctx);
      await requireUnlocked(tx, ctx, id, solved);
      await this.checkSpeed(tx, ctx, team.id);
      const { left, retryAt } = await this.attemptsOf(tx, ctx, challenge, team.id);
      if (retryAt)
        throw tooMany(
          (retryAt.getTime() - Date.now()) / 1000,
          forMode(ctx, 'Tu equipo usó todos sus intentos.', 'Usaste todos tus intentos.'),
        );
      if (left === 0)
        throw forbidden(
          'no_attempts',
          forMode(
            ctx,
            'Tu equipo ya usó todos los intentos de este reto.',
            'Ya usaste todos los intentos de este reto.',
          ),
        );

      const { correct, rules } = await this.check(tx, ctx, challenge, team.id, answer);
      const save = async (sharedFromTeamId: string | null = null) => {
        const [row] = await tx
          .insert(submissions)
          .values({
            orgId: ctx.org.id,
            eventId: ctx.event.id,
            challengeId: id,
            teamId: team.id,
            membershipId: ctx.member!.id,
            answer,
            correct,
            sharedFromTeamId,
          })
          .returning({ id: submissions.id });
        return row!.id;
      };
      if (!correct) {
        await save(await this.findOwner(tx, ctx, challenge, team.id, answer));
        const attemptsLeft = left && left - 1;
        return { result: 'incorrect', message: wrongAnswer(ctx, rules, answer, attemptsLeft), attemptsLeft };
      }

      const members = challenge.solveRule === 'members' ? await membersOf(tx, team.id) : [];
      const before = await rightAnswers(tx, id, team.id);
      const own = { membershipId: ctx.member!.id, answer, byHand: false };
      const parts = countParts(challenge.solveRule, rules, members, [...before, own]);
      if (isComplete(parts)) return this.reward(tx, ctx, challenge, team, await save());
      if (parts.done === countParts(challenge.solveRule, rules, members, before).done)
        return {
          result: 'repeated',
          message: `Esa respuesta ya contaba. ${stillMissing(parts)}`,
          attemptsLeft: left,
        };
      await save();
      await this.live.publish(tx, ctx.org.id, { type: 'scoreboard' }, { teamId: team.id, teamOnly: true });
      return { result: 'partial', message: `Es correcta. ${stillMissing(parts)}`, attemptsLeft: left };
    });
  }

  async unlockHint(ctx: OrgContext, id: string, hintId: string): Promise<ChallengeHint> {
    requireRunning(ctx);
    const team = requireTeam(ctx);
    const { challenges: values } = await this.scoreboard.score(ctx, true);
    return this.db.org(ctx.org.id, async (tx) => {
      const challenge = await findChallenge(tx, ctx, id);
      await requireUnlocked(tx, ctx, id, await solvedBy(tx, team.id));
      // Dos compras a la vez no pueden gastar los mismos puntos.
      await tx.select({ id: teams.id }).from(teams).where(eq(teams.id, team.id)).for('update');
      const hints = await this.readHints(tx, id, team.id);
      const index = hints.findIndex(({ hint }) => hint.id === hintId);
      if (index === -1) throw notFound();
      const { hint, unlocked } = hints[index]!;
      if (unlocked) return hintView(hint, true);
      if (challenge.hintsInOrder && hints.slice(0, index).some((previous) => !previous.unlocked))
        throw forbidden('hint_waits', 'Las pistas se abren en orden. Abre primero la anterior.');
      if (hint.cost > 0) {
        const points = await this.scoreboard.pointsOf(tx, values, team.id);
        if (points < hint.cost)
          throw forbidden(
            'not_enough_points',
            `Esta pista cuesta ${plural(hint.cost, 'punto', 'puntos')} y ${forMode(ctx, 'tu equipo tiene', 'tienes')} ${formatNumber(points)}.`,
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
      // Una pista gratis no mueve el marcador: solo le importa al equipo.
      const audience = { teamId: team.id, teamOnly: hint.cost === 0 };
      await this.live.publish(tx, ctx.org.id, { type: 'scoreboard' }, audience);
      return hintView(hint, true);
    });
  }

  /** Qué le pareció el reto a alguien cuyo equipo lo resolvió. Puede cambiar de opinión. */
  async rate(ctx: OrgContext, id: string, opinion: { positive: boolean; comment: string }): Promise<void> {
    if (ctx.event.ratings === 'off')
      throw forbidden('ratings_off', 'En este evento no se piden opiniones sobre los retos.');
    const team = requireTeam(ctx);
    await this.db.org(ctx.org.id, async (tx) => {
      await findChallenge(tx, ctx, id);
      if (!(await solvedBy(tx, team.id)).has(id))
        throw forbidden(
          'not_solved',
          `Podrás opinar cuando ${forMode(ctx, 'tu equipo resuelva', 'resuelvas')} el reto.`,
        );
      const values = { ...opinion, createdAt: new Date() };
      await tx
        .insert(challengeRatings)
        .values({ orgId: ctx.org.id, challengeId: id, membershipId: ctx.member!.id, ...values })
        .onConflictDoUpdate({
          target: [challengeRatings.challengeId, challengeRatings.membershipId],
          set: values,
        });
    });
  }

  async openCopy(ctx: OrgContext, id: string, reset = false): Promise<WebCopy> {
    if (!staff(ctx)) requireRunning(ctx);
    const owner = staff(ctx) ? `prueba:${ctx.member!.id}` : requireTeam(ctx).id;
    const challenge = await this.db.org(ctx.org.id, async (tx) => {
      const row = await findChallenge(tx, ctx, id);
      if (!hasCopy(row)) throw notFound('Este reto no tiene una página que abrir.');
      await requireUnlocked(tx, ctx, id, await solvedBy(tx, ctx.participant?.team?.id));
      return row;
    });
    return this.copies.open(ctx, challenge, owner, reset);
  }

  /** Archivo de un reto que esta persona puede ver. */
  async file(ctx: OrgContext, fileId: string) {
    return this.db.org(ctx.org.id, async (tx) => {
      const [file] = await tx.select().from(challengeFiles).where(eq(challengeFiles.id, fileId));
      if (!file) throw notFound('Ese archivo ya no está disponible.');
      await findChallenge(tx, ctx, file.challengeId);
      await requireUnlocked(tx, ctx, file.challengeId, await solvedBy(tx, ctx.participant?.team?.id));
      return file;
    });
  }

  /** Quien organiza prueba el reto desde la misma pantalla: no suma puntos ni queda en los envíos. */
  private async tryAnswer(ctx: OrgContext, id: string, answer: string): Promise<AnswerResult> {
    return this.db.org(ctx.org.id, async (tx) => {
      const challenge = await findChallenge(tx, ctx, id);
      const { correct, rules } = await this.check(tx, ctx, challenge, `prueba:${ctx.member!.id}`, answer);
      if (!correct)
        return {
          result: 'test_incorrect',
          message: wrongAnswer(ctx, rules, answer, null),
          attemptsLeft: null,
        };
      const found =
        challenge.solveRule === 'all' && rules.length > 1
          ? `Es una de las ${rules.length} respuestas que pide el reto.`
          : 'Es correcta.';
      return {
        result: 'test_correct',
        message: `${found} Es una prueba: no suma puntos.`,
        attemptsLeft: null,
      };
    });
  }

  private async partsOf(
    tx: Tx,
    ctx: OrgContext,
    row: WebChallenge,
    teamId: string | undefined,
  ): Promise<AnswerParts | null> {
    const rules = hasOwnAnswers(row) ? [] : await rulesOf(tx, row.id);
    if (!asksForMore(row.solveRule, rules, ctx.event.mode)) return null;
    const members = teamId ? await membersOf(tx, teamId) : [];
    const right = teamId ? await rightAnswers(tx, row.id, teamId) : [];
    return countParts(row.solveRule, rules, members, right);
  }

  private async readHints(tx: Tx, challengeId: string, teamId: string | undefined) {
    const rows = await tx
      .select({ hint: challengeHints, unlock: hintUnlocks.id })
      .from(challengeHints)
      .leftJoin(
        hintUnlocks,
        and(eq(hintUnlocks.hintId, challengeHints.id), teamId ? eq(hintUnlocks.teamId, teamId) : sql`false`),
      )
      .where(eq(challengeHints.challengeId, challengeId))
      .orderBy(asc(challengeHints.position));
    return rows.map(({ hint, unlock }) => ({ hint, unlocked: unlock !== null }));
  }

  private async hintsOf(
    tx: Tx,
    ctx: OrgContext,
    row: ChallengeRow,
    teamId: string | undefined,
  ): Promise<ChallengeHint[]> {
    const hints = await this.readHints(tx, row.id, teamId);
    return hints.map(({ hint, unlocked }, index) =>
      hintView(
        hint,
        unlocked || staff(ctx),
        row.hintsInOrder && hints.slice(0, index).some((previous) => !previous.unlocked),
      ),
    );
  }

  private async nextOf(tx: Tx, ctx: OrgContext, { nextId }: ChallengeRow): Promise<ChallengeDetail['next']> {
    if (!nextId) return null;
    const [next] = await tx
      .select({ id: challenges.id, name: challenges.name })
      .from(challenges)
      .where(and(eq(challenges.id, nextId), isPublished, canOpen(ctx)));
    return next ?? null;
  }

  private async ratingOf(tx: Tx, ctx: OrgContext, id: string): Promise<ChallengeDetail['rating']> {
    const [own] = await tx
      .select({ positive: challengeRatings.positive, comment: challengeRatings.comment })
      .from(challengeRatings)
      .where(and(eq(challengeRatings.challengeId, id), eq(challengeRatings.membershipId, ctx.member!.id)));
    return own ?? null;
  }

  /** Solo gastan intentos las respuestas incorrectas que la organización no cambió. */
  private async attemptsOf(tx: Tx, ctx: OrgContext, row: ChallengeRow, teamId: string | undefined) {
    if (!row.maxAttempts || !teamId) return { left: row.maxAttempts, retryAt: null };
    const [failures] = await tx
      .select({ total: sql<number>`count(*)::int`, last: max(submissions.createdAt) })
      .from(submissions)
      .leftJoin(submissionReviews, eq(submissionReviews.submissionId, submissions.id))
      .where(
        and(
          eq(submissions.teamId, teamId),
          eq(submissions.challengeId, row.id),
          eq(submissions.correct, false),
          isNull(submissionReviews.verdict),
        ),
      );
    return remainingAttempts(row.maxAttempts, ctx.event.retryMinutes, failures!);
  }

  /** Frena a quien prueba respuestas sin parar, en todos los retos a la vez. */
  private async checkSpeed(tx: Tx, ctx: OrgContext, teamId: string): Promise<void> {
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
      `${forMode(ctx, 'Tu equipo falló', 'Fallaste')} ${recent.length} veces en un minuto.`,
    );
  }

  private async check(tx: Tx, ctx: OrgContext, challenge: WebChallenge, owner: string, answer: string) {
    if (hasOwnAnswers(challenge)) {
      const rules: AnswerRule[] = [
        { kind: 'exact', value: this.copies.answerOf(ctx, challenge.id, owner), tolerant: true },
      ];
      return { rules, correct: this.copies.accepts(challenge.id, owner, answer) };
    }
    const rules = await rulesOf(tx, challenge.id);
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
    if (!solve) return alreadySolved(ctx);
    const [count] = await tx
      .select({ total: sql<number>`count(*)::int` })
      .from(solves)
      .innerJoin(teams, eq(teams.id, solves.teamId))
      .where(and(eq(solves.challengeId, challenge.id), isRanked));
    const total = count!.total;
    // De un equipo oculto solo se dice que algo cambió, no quién acertó.
    const notice: LiveMessage = team.hidden
      ? { type: 'scoreboard' }
      : { type: 'solve', challenge: challenge.name, team: team.name, first: total === 1 };
    const module =
      challenge.moduleId && (await listModules(tx, ctx.event.id)).find(({ id }) => id === challenge.moduleId);
    const divisionIds = module ? module.divisionIds : null;
    await this.live.publish(tx, ctx.org.id, notice, { teamId: team.id, divisionIds });
    const points = plural(challengeValue(challenge, total), 'punto', 'puntos');
    return {
      result: 'correct',
      message: `Sumas ${points} y enciendes una estrella en ${challenge.category}.`,
      attemptsLeft: null,
    };
  }
}

const hintView = (
  { id, title, cost, content }: typeof challengeHints.$inferSelect,
  unlocked: boolean,
  waits = false,
): ChallengeHint => ({
  id,
  title,
  cost,
  unlocked,
  waits: !unlocked && waits,
  content: unlocked ? content : null,
});

const canReadSolution = (ctx: OrgContext, { solutionTime }: ChallengeRow, solved: boolean): boolean =>
  staff(ctx) ||
  solutionTime === 'always' ||
  (solutionTime === 'solved' && solved) ||
  (solutionTime === 'ended' && eventPhase(ctx.event) === 'ended');

function stillMissing({ done, total, waiting }: AnswerParts): string {
  const missing = total - done;
  if (waiting.length === 0)
    return `${missing === 1 ? 'Falta' : 'Faltan'} ${plural(missing, 'respuesta', 'respuestas')} para resolver el reto.`;
  return `${missing === 1 ? 'Falta' : 'Faltan'} por responder ${new Intl.ListFormat('es').format(waiting)}.`;
}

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
  const wait = ctx.event.retryMinutes;
  const last =
    attemptsLeft === 0
      ? wait
        ? `Era el último intento: podrás volver a responder en ${plural(wait, 'minuto', 'minutos')}.`
        : 'Era tu último intento en este reto.'
      : '';
  if (expectsShape && !/^\w+\{.+\}$/.test(answer))
    return `Falta el formato: la respuesta completa tiene la forma ${shape}...}. ${last}`.trim();
  return `No es correcta. ${last || 'Revisa que esté completa y vuelve a intentarlo.'}`;
}
