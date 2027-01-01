import { type Page, plural, type SubmissionRow, type Verdict } from '@innovaverso/contracts';
import { Injectable } from '@nestjs/common';
import { and, eq, inArray } from 'drizzle-orm';
import { settle } from '../challenges/solving.js';
import { audit } from '../core/audit.js';
import type { OrgContext } from '../core/context.js';
import { Database, type Tx } from '../core/database.js';
import { notFound } from '../core/errors.js';
import { LiveBus } from '../core/live-bus.js';
import { submissionReviews, submissions } from '../database/schema.js';
import { countSubmissions, listSubmissions, type SubmissionFilter } from './list-submissions.js';

const pageSize = 50;

type Sent = Pick<typeof submissions.$inferSelect, 'id' | 'challengeId' | 'teamId'>;

/** Lo que la organización ve y corrige de las respuestas enviadas. */
@Injectable()
export class SubmissionsService {
  constructor(
    private readonly db: Database,
    private readonly live: LiveBus,
  ) {}

  page(
    ctx: OrgContext,
    { page, ...query }: Omit<SubmissionFilter, 'eventId'> & { page: number },
  ): Promise<Page<SubmissionRow>> {
    const filter = { ...query, eventId: ctx.event.id };
    return this.db.org(ctx.org.id, async (tx) => ({
      items: await listSubmissions(tx, filter, pageSize, (page - 1) * pageSize),
      total: await countSubmissions(tx, filter),
      page,
      pageSize,
    }));
  }

  /** Da por buenas unas respuestas, las anula o deshace lo que se había decidido. */
  async review(ctx: OrgContext, ids: string[], verdict: Verdict | null): Promise<void> {
    await this.db.org(ctx.org.id, async (tx) => {
      const rows = await tx
        .select({ id: submissions.id, challengeId: submissions.challengeId, teamId: submissions.teamId })
        .from(submissions)
        .where(and(inArray(submissions.id, ids), eq(submissions.eventId, ctx.event.id)));
      if (rows.length === 0) throw notFound('Esas respuestas ya no están.');
      if (verdict) await saveVerdict(tx, ctx, rows, verdict);
      else
        await tx.delete(submissionReviews).where(
          inArray(
            submissionReviews.submissionId,
            rows.map((row) => row.id),
          ),
        );
      await settleAll(tx, ctx, rows);
      const what = plural(rows.length, 'respuesta', 'respuestas');
      await audit(
        tx,
        ctx,
        verdict === 'accepted'
          ? `dio por ${rows.length === 1 ? 'buena' : 'buenas'} ${what}`
          : verdict === 'annulled'
            ? `anuló ${what}`
            : `deshizo la corrección de ${what}`,
      );
      await this.live.publish(tx, ctx.org.id, { type: 'scoreboard' });
    });
  }
}

/** Anota la decisión con el nombre de quien la toma. */
export async function saveVerdict(tx: Tx, ctx: OrgContext, rows: Sent[], verdict: Verdict): Promise<void> {
  const values = { verdict, reviewer: ctx.member!.displayName, createdAt: new Date() };
  await tx
    .insert(submissionReviews)
    .values(rows.map((row) => ({ orgId: ctx.org.id, submissionId: row.id, ...values })))
    .onConflictDoUpdate({ target: submissionReviews.submissionId, set: values });
}

/** Revisa los aciertos de cada equipo y reto afectados. Devuelve cuántos son. */
export async function settleAll(tx: Tx, ctx: OrgContext, rows: Sent[]): Promise<number> {
  // Siempre en el mismo orden: así dos personas que corrigen a la vez no se bloquean entre ellas.
  const pairs = [...new Map(rows.map((row) => [`${row.challengeId}:${row.teamId}`, row]))].sort(([a], [b]) =>
    a < b ? -1 : 1,
  );
  for (const [, { challengeId, teamId }] of pairs) await settle(tx, ctx, challengeId, teamId);
  return pairs.length;
}
