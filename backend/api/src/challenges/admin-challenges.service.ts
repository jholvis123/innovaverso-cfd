import {
  type AdminChallenge,
  type AdminChallengeRow,
  type AnswerRule,
  type AnswerTest,
  type AnswerTestInput,
  type ChallengeData,
  type ChallengeFile,
  type ChallengeKind,
  type ChallengeState,
  challengeStateLabels,
  type TestCopyData,
  type WebCopy,
} from '@innovaverso/contracts';
import { Injectable } from '@nestjs/common';
import { and, asc, eq, inArray, notInArray, sql } from 'drizzle-orm';
import { audit } from '../core/audit.js';
import type { OrgContext } from '../core/context.js';
import { Database, type Tx } from '../core/database.js';
import { ApiError, badField, notFound } from '../core/errors.js';
import { LiveBus } from '../core/live-bus.js';
import {
  challengeAnswers,
  challengeFiles,
  challengeHints,
  challengeRequirements,
  challenges,
  sites,
  solves,
  submissions,
} from '../database/schema.js';
import { FileStorage } from '../files/file-storage.js';
import { originalName, type UploadedFileInfo } from '../files/uploads.js';
import { type SiteRow, SitesService, siteView } from '../sites/sites.service.js';
import { WebCopiesService } from '../web-copies/web-copies.service.js';
import { matches, patternProblem } from './answers.js';
import { fileView } from './file-view.js';

const maxFilesPerChallenge = 10;
/** Cada persona tiene una sola copia para probar lo que está escribiendo. */
const unsaved = 'sin-guardar';

/** Todo lo que hace quien crea retos. */
@Injectable()
export class AdminChallengesService {
  constructor(
    private readonly db: Database,
    private readonly live: LiveBus,
    private readonly storage: FileStorage,
    private readonly sites: SitesService,
    private readonly copies: WebCopiesService,
  ) {}

  list(ctx: OrgContext): Promise<AdminChallengeRow[]> {
    return this.db.org(ctx.org.id, (tx) =>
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
          solves: tx.$count(solves, eq(solves.challengeId, challenges.id)),
          attempts: tx.$count(submissions, eq(submissions.challengeId, challenges.id)),
        })
        .from(challenges)
        .where(eq(challenges.eventId, ctx.event.id))
        .orderBy(asc(challenges.category), asc(challenges.points), asc(challenges.name)),
    );
  }

  detail(ctx: OrgContext, id: string): Promise<AdminChallenge> {
    return this.db.org(ctx.org.id, async (tx) => {
      const row = await this.find(tx, ctx, id);
      const site = await this.findSite(tx, row.siteId);
      const answers = await tx
        .select()
        .from(challengeAnswers)
        .where(eq(challengeAnswers.challengeId, id))
        .orderBy(asc(challengeAnswers.id));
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
        hints: hints.map(({ id, content, cost }) => ({ id, content, cost })),
        requires: requires.map((item) => item.requiredId),
        files: files.map((file) => fileView(ctx, file)),
        solves: await tx.$count(solves, eq(solves.challengeId, id)),
      };
    });
  }

  async create(ctx: OrgContext, data: ChallengeData): Promise<{ id: string }> {
    return this.db.org(ctx.org.id, async (tx) => {
      const ownAnswers = await this.checkSite(tx, data);
      const [row] = await tx
        .insert(challenges)
        .values({ ...columns(data), orgId: ctx.org.id, eventId: ctx.event.id, authorId: ctx.member!.id })
        .returning({ id: challenges.id });
      await this.saveParts(tx, ctx, row!.id, data, ownAnswers);
      await audit(tx, ctx, `${data.state === 'visible' ? 'publicó' : 'creó'} el reto «${data.name}»`);
      await this.live.publish(tx, ctx.org.id, { type: 'challenges' });
      return row!;
    });
  }

  async update(ctx: OrgContext, id: string, data: ChallengeData): Promise<void> {
    await this.db.org(ctx.org.id, async (tx) => {
      const previous = await this.find(tx, ctx, id);
      const ownAnswers = await this.checkSite(tx, data);
      await tx
        .update(challenges)
        .set({ ...columns(data), updatedAt: new Date() })
        .where(eq(challenges.id, id));
      await this.saveParts(tx, ctx, id, data, ownAnswers);
      const publishes = previous.state !== 'visible' && data.state === 'visible';
      await audit(tx, ctx, `${publishes ? 'publicó' : 'cambió'} el reto «${data.name}»`);
      await this.live.publish(tx, ctx.org.id, { type: 'challenges' });
    });
  }

  /** Publica, oculta o devuelve a borrador varios retos a la vez. */
  async setState(ctx: OrgContext, ids: string[], state: ChallengeState): Promise<void> {
    await this.db.org(ctx.org.id, async (tx) => {
      const rows = await tx
        .select({
          id: challenges.id,
          name: challenges.name,
          kind: challenges.kind,
          connectionInfo: challenges.connectionInfo,
          personal: sites.personal,
          answers: tx.$count(challengeAnswers, eq(challengeAnswers.challengeId, challenges.id)),
        })
        .from(challenges)
        .leftJoin(sites, eq(sites.id, challenges.siteId))
        .where(and(inArray(challenges.id, ids), eq(challenges.eventId, ctx.event.id)));
      const problems = rows.flatMap((row) => {
        const missing = missingToPublish(row);
        return missing ? `En «${row.name}» falta ${missing}.` : [];
      });
      if (state === 'visible' && problems.length > 0)
        throw new ApiError(400, 'incomplete', problems.join(' '));
      if (rows.length === 0) throw notFound('Esos retos ya no existen.');
      await tx
        .update(challenges)
        .set({ state, updatedAt: new Date() })
        .where(
          inArray(
            challenges.id,
            rows.map((row) => row.id),
          ),
        );
      const what = rows.length === 1 ? `el reto «${rows[0]!.name}»` : `${rows.length} retos`;
      await audit(tx, ctx, `pasó ${what} a ${challengeStateLabels[state].toLowerCase()}`);
      await this.live.publish(tx, ctx.org.id, { type: 'challenges' });
    });
  }

  async remove(ctx: OrgContext, id: string): Promise<void> {
    const keys = await this.db.org(ctx.org.id, async (tx) => {
      const row = await this.find(tx, ctx, id);
      const files = await tx
        .select({ key: challengeFiles.storageKey })
        .from(challengeFiles)
        .where(eq(challengeFiles.challengeId, id));
      await tx.delete(challenges).where(eq(challenges.id, id));
      await audit(tx, ctx, `borró el reto «${row.name}»`);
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
      const values = { content: hint.content, cost: hint.cost, position };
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
});
