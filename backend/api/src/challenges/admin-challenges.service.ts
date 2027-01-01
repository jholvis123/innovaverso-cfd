import {
  type AdminChallenge,
  type AdminChallengeRow,
  type AnswerRule,
  type AnswerTest,
  type AnswerTestInput,
  type ChallengeData,
  type ChallengeFile,
  type ChallengeKind,
  type ChallengeNote,
  type ChallengeState,
  challengeStateLabels,
  type Difficulty,
  hasRole,
  plural,
  type TestCopyData,
  type WebCopy,
} from '@innovaverso/contracts';
import { Injectable } from '@nestjs/common';
import { and, asc, desc, eq, inArray, isNull, notInArray, sql } from 'drizzle-orm';
import { audit } from '../core/audit.js';
import type { OrgContext } from '../core/context.js';
import { Database, type Tx } from '../core/database.js';
import { ApiError, badField, forbidden, notFound } from '../core/errors.js';
import { LiveBus } from '../core/live-bus.js';
import {
  challengeAnswers,
  challengeFiles,
  challengeHints,
  challengeNotes,
  challengeRequirements,
  challenges,
  sites,
  solves,
  submissionReviews,
  submissions,
  teams,
} from '../database/schema.js';
import { FileStorage } from '../files/file-storage.js';
import { originalName, type UploadedFileInfo } from '../files/uploads.js';
import { isRanked } from '../scoreboard/ranked.js';
import { ScoreboardService } from '../scoreboard/scoreboard.service.js';
import { type SiteRow, SitesService, siteView } from '../sites/sites.service.js';
import { isRight } from '../submissions/list-submissions.js';
import { settleAll } from '../submissions/submissions.service.js';
import { WebCopiesService } from '../web-copies/web-copies.service.js';
import { matches, patternProblem } from './answers.js';
import { fileView } from './file-view.js';
import { checkModule } from './modules.js';
import { readRatings } from './ratings.js';
import { rulesOf } from './solving.js';
import { audienceOf } from './visibility.js';

const maxFilesPerChallenge = 10;
/** Cada persona tiene una sola copia para probar lo que está escribiendo. */
const unsaved = 'sin-guardar';

/** Lo que se puede cambiar en varios retos a la vez. */
interface ChallengeChanges {
  state?: ChallengeState | undefined;
  category?: string | undefined;
  difficulty?: Difficulty | undefined;
  points?: number | undefined;
  moduleId?: string | null | undefined;
  publishAt?: string | null | undefined;
}

/** Equipos del marcador que lo resolvieron. */
const rankedSolves = sql<number>`(select count(*)::int from ${solves}
  inner join ${teams} on ${eq(teams.id, solves.teamId)}
  where ${and(eq(solves.challengeId, challenges.id), isRanked)})`;

/** Todo lo que hace quien crea retos. */
@Injectable()
export class AdminChallengesService {
  constructor(
    private readonly db: Database,
    private readonly live: LiveBus,
    private readonly storage: FileStorage,
    private readonly sites: SitesService,
    private readonly copies: WebCopiesService,
    private readonly scoreboard: ScoreboardService,
  ) {}

  async list(ctx: OrgContext): Promise<AdminChallengeRow[]> {
    const score = await this.scoreboard.score(ctx, true);
    const rows = await this.db.org(ctx.org.id, (tx) =>
      tx
        .select({
          id: challenges.id,
          name: challenges.name,
          category: challenges.category,
          difficulty: challenges.difficulty,
          points: challenges.points,
          state: challenges.state,
          scoring: challenges.scoring,
          kind: challenges.kind,
          moduleId: challenges.moduleId,
          publishAt: challenges.publishAt,
          position: challenges.position,
          tags: challenges.tags,
          topics: challenges.topics,
          solves: rankedSolves,
          attempts: tx.$count(submissions, eq(submissions.challengeId, challenges.id)),
          notes: tx.$count(challengeNotes, eq(challengeNotes.challengeId, challenges.id)),
        })
        .from(challenges)
        .where(eq(challenges.eventId, ctx.event.id))
        .orderBy(
          asc(challenges.position),
          asc(challenges.category),
          asc(challenges.points),
          asc(challenges.name),
        ),
    );
    return rows.map((row) => ({
      ...row,
      publishAt: row.publishAt?.toISOString() ?? null,
      audience: audienceOf(score, row.moduleId),
    }));
  }

  detail(ctx: OrgContext, id: string): Promise<AdminChallenge> {
    return this.db.org(ctx.org.id, async (tx) => {
      const row = await this.find(tx, ctx, id);
      const site = await this.findSite(tx, row.siteId);
      const answers = await rulesOf(tx, id);
      const hints = await tx
        .select()
        .from(challengeHints)
        .where(eq(challengeHints.challengeId, id))
        .orderBy(asc(challengeHints.position));
      const files = await tx
        .select()
        .from(challengeFiles)
        .where(eq(challengeFiles.challengeId, id))
        .orderBy(asc(challengeFiles.name));
      const requires = await tx
        .select()
        .from(challengeRequirements)
        .where(eq(challengeRequirements.challengeId, id));
      const notes = await tx
        .select()
        .from(challengeNotes)
        .where(eq(challengeNotes.challengeId, id))
        .orderBy(desc(challengeNotes.createdAt));
      return {
        id: row.id,
        name: row.name,
        category: row.category,
        difficulty: row.difficulty,
        description: row.description,
        state: row.state,
        scoring: row.scoring,
        points: row.points,
        minPoints: row.minPoints,
        decay: row.decay,
        maxAttempts: row.maxAttempts,
        kind: row.kind,
        site: site && siteView(ctx, site),
        connectionInfo: row.connectionInfo,
        template: row.template,
        templateConfig: row.templateConfig,
        answers: answers.map(({ kind, value, tolerant }) => ({ kind, value, tolerant })),
        solveRule: row.solveRule,
        hints: hints.map(({ id, title, content, cost }) => ({ id, title, content, cost })),
        hintsInOrder: row.hintsInOrder,
        requires: requires.map((item) => item.requiredId),
        moduleId: row.moduleId,
        publishAt: row.publishAt?.toISOString() ?? null,
        nextId: row.nextId,
        solution: row.solution,
        solutionTime: row.solutionTime,
        tags: row.tags,
        topics: row.topics,
        credit: row.credit,
        files: files.map((file) => fileView(ctx, file)),
        solves: await tx.$count(solves, eq(solves.challengeId, id)),
        notes: notes.map((note) => noteView(ctx, note)),
        ratings: await readRatings(tx, id),
      };
    });
  }

  async create(ctx: OrgContext, data: ChallengeData): Promise<{ id: string }> {
    return this.db.org(ctx.org.id, async (tx) => {
      const id = await this.insert(tx, ctx, data);
      await audit(tx, ctx, `${data.state === 'visible' ? 'publicó' : 'creó'} el reto «${data.name}»`);
      await this.live.publish(tx, ctx.org.id, { type: 'challenges' });
      return { id };
    });
  }

  /** Crea los retos de una lista. Si uno falla, no se crea ninguno. */
  async createMany(ctx: OrgContext, list: ChallengeData[]): Promise<void> {
    await this.db.org(ctx.org.id, async (tx) => {
      for (const data of list) await this.insert(tx, ctx, data);
      await audit(tx, ctx, `añadió ${plural(list.length, 'reto', 'retos')} desde una lista`);
      await this.live.publish(tx, ctx.org.id, { type: 'challenges' });
    });
  }

  async update(ctx: OrgContext, id: string, data: ChallengeData): Promise<void> {
    await this.db.org(ctx.org.id, async (tx) => {
      const previous = await this.find(tx, ctx, id);
      const ownAnswers = await this.checkSite(tx, data);
      await this.checkLinks(tx, ctx, id, data);
      await tx
        .update(challenges)
        .set({ ...columns(data), updatedAt: new Date() })
        .where(eq(challenges.id, id));
      await this.saveParts(tx, ctx, id, data, ownAnswers);
      await this.settlePending(tx, ctx, id);
      const publishes = previous.state !== 'visible' && data.state === 'visible';
      await audit(tx, ctx, `${publishes ? 'publicó' : 'cambió'} el reto «${data.name}»`);
      await this.live.publish(tx, ctx.org.id, { type: 'challenges' });
    });
  }

  /** Cambia lo mismo en varios retos a la vez. */
  async updateMany(
    ctx: OrgContext,
    ids: string[],
    { publishAt, points, ...changes }: ChallengeChanges,
  ): Promise<void> {
    await this.db.org(ctx.org.id, async (tx) => {
      const { found, what } = await this.findMany(tx, ctx, ids);
      if (changes.state === 'visible') await this.requireComplete(tx, found);
      await checkModule(tx, ctx, changes.moduleId);
      await tx
        .update(challenges)
        .set({
          ...changes,
          ...(publishAt !== undefined && { publishAt: publishAt ? new Date(publishAt) : null }),
          ...(points !== undefined && {
            points,
            minPoints: sql`case when ${challenges.scoring} = 'static' then ${points}::int
              else least(${challenges.minPoints}, ${points}::int) end`,
          }),
          updatedAt: new Date(),
        })
        .where(inArray(challenges.id, found));
      await audit(
        tx,
        ctx,
        changes.state
          ? `pasó ${what} a ${challengeStateLabels[changes.state].toLowerCase()}`
          : `cambió ${what}`,
      );
      await this.live.publish(tx, ctx.org.id, { type: 'challenges' });
    });
  }

  /** Orden en que aparecen. Los que no están en la lista van detrás, del que menos vale al que más. */
  async setOrder(ctx: OrgContext, ids: string[]): Promise<void> {
    await this.db.org(ctx.org.id, async (tx) => {
      await tx
        .update(challenges)
        .set({ position: sql`array_position(${sql.param(ids)}::uuid[], ${challenges.id})` })
        .where(eq(challenges.eventId, ctx.event.id));
      await audit(
        tx,
        ctx,
        ids.length > 0 ? 'cambió el orden de los retos' : 'volvió al orden automático de los retos',
      );
      await this.live.publish(tx, ctx.org.id, { type: 'challenges' });
    });
  }

  async remove(ctx: OrgContext, ids: string[]): Promise<void> {
    const keys = await this.db.org(ctx.org.id, async (tx) => {
      const { found, what } = await this.findMany(tx, ctx, ids);
      const files = await tx
        .select({ key: challengeFiles.storageKey })
        .from(challengeFiles)
        .where(inArray(challengeFiles.challengeId, found));
      await tx.update(challenges).set({ nextId: null }).where(inArray(challenges.nextId, found));
      await tx.delete(challenges).where(inArray(challenges.id, found));
      await audit(tx, ctx, `borró ${what}`);
      await this.live.publish(tx, ctx.org.id, { type: 'challenges' });
      return this.unused(
        tx,
        files.map((file) => file.key),
      );
    });
    await this.storage.remove(...keys);
  }

  async addFile(ctx: OrgContext, id: string, upload: UploadedFileInfo): Promise<ChallengeFile> {
    const name = originalName(upload);
    const stored = await this.storage.adopt(ctx.org.id, upload.path);
    try {
      return await this.db.org(ctx.org.id, async (tx) => {
        const row = await this.find(tx, ctx, id);
        const total = await tx.$count(challengeFiles, eq(challengeFiles.challengeId, id));
        if (total >= maxFilesPerChallenge)
          throw badField('file', `Cada reto admite hasta ${maxFilesPerChallenge} archivos.`);
        const [file] = await tx
          .insert(challengeFiles)
          .values({
            orgId: ctx.org.id,
            challengeId: id,
            name,
            size: stored.size,
            sha256: stored.sha256,
            storageKey: stored.key,
          })
          .returning();
        await audit(tx, ctx, `añadió el archivo «${name}» al reto «${row.name}»`);
        return fileView(ctx, file!);
      });
    } catch (error) {
      await this.storage.remove(stored.key);
      throw error;
    }
  }

  async removeFile(ctx: OrgContext, id: string, fileId: string): Promise<void> {
    const keys = await this.db.org(ctx.org.id, async (tx) => {
      const row = await this.find(tx, ctx, id);
      const [file] = await tx
        .delete(challengeFiles)
        .where(and(eq(challengeFiles.id, fileId), eq(challengeFiles.challengeId, id)))
        .returning();
      if (!file) throw notFound('Ese archivo ya no existe.');
      await audit(tx, ctx, `quitó el archivo «${file.name}» del reto «${row.name}»`);
      return this.unused(tx, [file.storageKey]);
    });
    await this.storage.remove(...keys);
  }

  async addNote(ctx: OrgContext, id: string, body: string): Promise<ChallengeNote> {
    return this.db.org(ctx.org.id, async (tx) => {
      await this.find(tx, ctx, id);
      const { id: authorId, displayName: authorName } = ctx.member!;
      const [note] = await tx
        .insert(challengeNotes)
        .values({ orgId: ctx.org.id, challengeId: id, authorId, authorName, body })
        .returning();
      return noteView(ctx, note!);
    });
  }

  async removeNote(ctx: OrgContext, id: string, noteId: string): Promise<void> {
    await this.db.org(ctx.org.id, async (tx) => {
      const own = and(eq(challengeNotes.id, noteId), eq(challengeNotes.challengeId, id));
      const [note] = await tx.select().from(challengeNotes).where(own);
      if (!note) throw notFound('Esa nota ya no existe.');
      if (!noteView(ctx, note).mine && !hasRole(ctx.member!.role, 'admin'))
        throw forbidden('not_yours', 'Solo puede borrarla quien la escribió o quien administra.');
      await tx.delete(challengeNotes).where(own);
    });
  }

  /** Abre una copia nueva de lo que hay en el formulario, aunque todavía no esté guardado. */
  async testCopy(ctx: OrgContext, data: TestCopyData): Promise<WebCopy> {
    const source =
      data.kind === 'site'
        ? { site: await this.sites.find(ctx, data.siteId), template: null, templateConfig: null }
        : { site: null, template: data.template, templateConfig: data.templateConfig };
    return this.copies.open(ctx, { ...source, id: unsaved, kind: data.kind }, ctx.member!.id, true);
  }

  /** Prueba una respuesta con lo que hay en el formulario, aunque todavía no esté guardado. */
  testAnswer(ctx: OrgContext, { answers, answer, inCopy }: AnswerTestInput): AnswerTest {
    checkPatterns(answers);
    const correct = inCopy
      ? this.copies.accepts(unsaved, ctx.member!.id, answer)
      : answers.some((rule) => matches(rule, answer));
    return { correct, message: `Esa respuesta ${correct ? '' : 'no '}se acepta.` };
  }

  /** Los eventos copiados comparten archivos: solo se borra del disco lo que ya nadie usa. */
  private async unused(tx: Tx, keys: string[]): Promise<string[]> {
    if (keys.length === 0) return [];
    const used = await tx
      .select({ key: challengeFiles.storageKey })
      .from(challengeFiles)
      .where(inArray(challengeFiles.storageKey, keys));
    return keys.filter((key) => !used.some((row) => row.key === key));
  }

  private async findSite(tx: Tx, id: string | null): Promise<SiteRow | null> {
    if (!id) return null;
    const [row] = await tx.select().from(sites).where(eq(sites.id, id));
    return row ?? null;
  }

  /** Comprueba la página que trae el reto. Devuelve si cada equipo tendrá su propia respuesta. */
  private async checkSite(tx: Tx, data: ChallengeData): Promise<boolean> {
    if (data.kind !== 'site') return data.kind === 'template';
    const site = await this.findSite(tx, data.siteId);
    if (data.siteId && !site) throw badField('siteId', 'Esa página ya no está guardada. Súbela otra vez.');
    if (data.state === 'visible' && !site?.personal && data.answers.length === 0)
      throw badField('answers', 'Escribe la respuesta correcta para poder publicarlo');
    return Boolean(site?.personal);
  }

  private async find(tx: Tx, ctx: OrgContext, id: string) {
    const [row] = await tx
      .select()
      .from(challenges)
      .where(and(eq(challenges.id, id), eq(challenges.eventId, ctx.event.id)));
    if (!row) throw notFound('Ese reto ya no existe.');
    return row;
  }

  /** Los que existen de una lista, y cómo nombrarlos en el registro de cambios. */
  private async findMany(tx: Tx, ctx: OrgContext, ids: string[]) {
    const rows = await tx
      .select({ id: challenges.id, name: challenges.name })
      .from(challenges)
      .where(and(inArray(challenges.id, ids), eq(challenges.eventId, ctx.event.id)));
    if (rows.length === 0) throw notFound('Esos retos ya no existen.');
    return {
      found: rows.map((row) => row.id),
      what: rows.length === 1 ? `el reto «${rows[0]!.name}»` : `${rows.length} retos`,
    };
  }

  private async requireComplete(tx: Tx, ids: string[]): Promise<void> {
    const rows = await tx
      .select({
        name: challenges.name,
        kind: challenges.kind,
        connectionInfo: challenges.connectionInfo,
        personal: sites.personal,
        answers: tx.$count(challengeAnswers, eq(challengeAnswers.challengeId, challenges.id)),
      })
      .from(challenges)
      .leftJoin(sites, eq(sites.id, challenges.siteId))
      .where(inArray(challenges.id, ids));
    const problems = rows.flatMap((row) => {
      const missing = missingToPublish(row);
      return missing ? `En «${row.name}» falta ${missing}.` : [];
    });
    if (problems.length > 0) throw new ApiError(400, 'incomplete', problems.join(' '));
  }

  private async insert(tx: Tx, ctx: OrgContext, data: ChallengeData): Promise<string> {
    const ownAnswers = await this.checkSite(tx, data);
    await this.checkLinks(tx, ctx, null, data);
    const [row] = await tx
      .insert(challenges)
      .values({ ...columns(data), orgId: ctx.org.id, eventId: ctx.event.id, authorId: ctx.member!.id })
      .returning({ id: challenges.id });
    await this.saveParts(tx, ctx, row!.id, data, ownAnswers);
    return row!.id;
  }

  /** El módulo y el reto siguiente tienen que ser de este evento. */
  private async checkLinks(
    tx: Tx,
    ctx: OrgContext,
    id: string | null,
    { moduleId, nextId }: ChallengeData,
  ): Promise<void> {
    await checkModule(tx, ctx, moduleId);
    if (!nextId) return;
    if (nextId === id) throw badField('nextId', 'El siguiente tiene que ser otro reto');
    const found = await tx.$count(
      challenges,
      and(eq(challenges.id, nextId), eq(challenges.eventId, ctx.event.id)),
    );
    if (found === 0) throw badField('nextId', 'Ese reto ya no existe. Elige otro');
  }

  /** Si ahora el reto pide menos, hay equipos que ya enviaron todo lo que hace falta. */
  private async settlePending(tx: Tx, ctx: OrgContext, id: string): Promise<void> {
    const rows = await tx
      .select({ id: submissions.id, challengeId: submissions.challengeId, teamId: submissions.teamId })
      .from(submissions)
      .leftJoin(submissionReviews, eq(submissionReviews.submissionId, submissions.id))
      .leftJoin(
        solves,
        and(eq(solves.challengeId, submissions.challengeId), eq(solves.teamId, submissions.teamId)),
      )
      .where(and(eq(submissions.challengeId, id), isRight, isNull(solves.id)));
    await settleAll(tx, ctx, rows);
  }

  private async saveParts(
    tx: Tx,
    ctx: OrgContext,
    id: string,
    data: ChallengeData,
    ownAnswers: boolean,
  ): Promise<void> {
    const orgId = ctx.org.id;
    checkPatterns(data.answers);
    await tx.delete(challengeAnswers).where(eq(challengeAnswers.challengeId, id));
    if (data.answers.length > 0 && !ownAnswers)
      await tx
        .insert(challengeAnswers)
        .values(data.answers.map((answer) => ({ ...answer, orgId, challengeId: id })));

    // Las pistas conservan su identificador: quien ya pagó por una la sigue viendo.
    const kept = data.hints.flatMap((hint) => hint.id ?? []);
    await tx
      .delete(challengeHints)
      .where(
        and(
          eq(challengeHints.challengeId, id),
          kept.length > 0 ? notInArray(challengeHints.id, kept) : sql`true`,
        ),
      );
    for (const [position, hint] of data.hints.entries()) {
      const values = { title: hint.title, content: hint.content, cost: hint.cost, position };
      if (hint.id)
        await tx
          .update(challengeHints)
          .set(values)
          .where(and(eq(challengeHints.id, hint.id), eq(challengeHints.challengeId, id)));
      else await tx.insert(challengeHints).values({ ...values, orgId, challengeId: id });
    }

    await tx.delete(challengeRequirements).where(eq(challengeRequirements.challengeId, id));
    const requires = [...new Set(data.requires)];
    if (requires.length === 0) return;
    await this.checkRequirements(tx, ctx, id, requires);
    await tx
      .insert(challengeRequirements)
      .values(requires.map((requiredId) => ({ orgId, challengeId: id, requiredId })));
  }

  /** Un reto no puede exigir otro que, a su vez, lo exija a él: nadie podría abrir ninguno. */
  private async checkRequirements(tx: Tx, ctx: OrgContext, id: string, requires: string[]): Promise<void> {
    const valid = await tx.$count(
      challenges,
      and(inArray(challenges.id, requires), eq(challenges.eventId, ctx.event.id)),
    );
    if (valid !== requires.length) throw badField('requires', 'Uno de los retos que elegiste ya no existe.');
    const links = await tx.select().from(challengeRequirements);
    const visited = new Set<string>();
    const pending = [...requires];
    while (pending.length > 0) {
      const current = pending.pop()!;
      if (current === id)
        throw badField('requires', 'Esos requisitos forman un círculo: ningún equipo podría abrir el reto.');
      if (visited.has(current)) continue;
      visited.add(current);
      pending.push(...links.filter((link) => link.challengeId === current).map((link) => link.requiredId));
    }
  }
}

function checkPatterns(rules: AnswerRule[]): void {
  for (const [index, rule] of rules.entries()) {
    const problem = patternProblem(rule);
    if (problem) throw badField(`answers.${index}.value`, problem);
  }
}

/** Lo que le falta a un reto para poder publicarse, si le falta algo. */
function missingToPublish(row: {
  kind: ChallengeKind;
  connectionInfo: string;
  personal: boolean | null;
  answers: number;
}): string | null {
  if (row.kind === 'template' || row.personal) return null;
  if (row.kind === 'site' && row.personal === null) return 'subir la página';
  if (row.kind === 'server' && !row.connectionInfo) return 'la dirección';
  return row.answers === 0 ? 'la respuesta correcta' : null;
}

const noteView = (ctx: OrgContext, note: typeof challengeNotes.$inferSelect): ChallengeNote => ({
  id: note.id,
  who: note.authorName,
  body: note.body,
  at: note.createdAt.toISOString(),
  mine: note.authorId === ctx.member!.id,
});

const columns = (data: ChallengeData) => ({
  name: data.name,
  category: data.category,
  difficulty: data.difficulty,
  description: data.description,
  state: data.state,
  scoring: data.scoring,
  points: data.points,
  minPoints: data.scoring === 'static' ? data.points : data.minPoints,
  decay: data.decay,
  maxAttempts: data.maxAttempts,
  // Solo se guarda lo que corresponde a cada tipo de reto.
  kind: data.kind,
  siteId: data.kind === 'site' ? data.siteId : null,
  connectionInfo: data.kind === 'server' ? data.connectionInfo : '',
  template: data.kind === 'template' ? data.template : null,
  templateConfig: data.kind === 'template' ? data.templateConfig : null,
  solveRule: data.solveRule,
  hintsInOrder: data.hintsInOrder,
  moduleId: data.moduleId,
  publishAt: data.publishAt ? new Date(data.publishAt) : null,
  nextId: data.nextId,
  solution: data.solution,
  solutionTime: data.solutionTime,
  tags: data.tags,
  topics: data.topics,
  credit: data.credit,
});
