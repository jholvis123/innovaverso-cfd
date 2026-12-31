import { auditLog } from '../database/schema.js';
import type { Tx } from './database.js';

/** Lo que hace falta saber de una petición para firmar el cambio; `OrgContext` lo cumple. */
interface Actor {
  org: { id: string };
  member: { id: string; displayName: string } | null;
  user?: { name: string } | null;
}

/** Deja constancia de quién hizo qué. Va en la misma transacción que el cambio. */
export async function audit(tx: Tx, ctx: Actor, summary: string): Promise<void> {
  await tx.insert(auditLog).values({
    orgId: ctx.org.id,
    actorId: ctx.member?.id,
    actorName: ctx.member?.displayName ?? ctx.user?.name ?? 'Sistema',
    summary,
  });
}
