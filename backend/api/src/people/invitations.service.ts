import {
  type AdminInvitation,
  type InvitationInput,
  isStaff,
  plural,
  roleLabels,
  type SecretLink,
} from '@innovaverso/contracts';
import { Injectable } from '@nestjs/common';
import { and, desc, eq, gt, lt } from 'drizzle-orm';
import { audit } from '../core/audit.js';
import { Config } from '../core/config.js';
import type { OrgContext } from '../core/context.js';
import { Database } from '../core/database.js';
import { forbidden, notFound } from '../core/errors.js';
import { newToken } from '../core/secrets.js';
import { invitations } from '../database/schema.js';

const day = 24 * 60 * 60 * 1000;

@Injectable()
export class InvitationsService {
  constructor(
    private readonly db: Database,
    private readonly config: Config,
  ) {}

  async create(ctx: OrgContext, input: InvitationInput): Promise<SecretLink> {
    if (input.role === 'admin' && ctx.member!.role !== 'owner')
      throw forbidden('owner_only', 'Solo quien es propietario puede invitar administradores.');
    const { token, hash } = newToken();
    const expiresAt = new Date(Date.now() + input.days * day);
    // Un enlace que da permisos sirve para una sola persona.
    const maxUses = isStaff(input.role) ? 1 : input.maxUses;
    await this.db.org(ctx.org.id, async (tx) => {
      await tx.insert(invitations).values({
        orgId: ctx.org.id,
        role: input.role,
        note: input.note,
        tokenHash: hash,
        maxUses,
        expiresAt,
        createdBy: ctx.member!.id,
      });
      await audit(
        tx,
        ctx,
        `creó una invitación de ${roleLabels[input.role].toLowerCase()} para ${plural(maxUses, 'persona', 'personas')}`,
      );
    });
    return {
      url: this.config.orgUrl(ctx.org.slug, `/invitacion#${token}`),
      expiresAt: expiresAt.toISOString(),
    };
  }

  /** Las que todavía se pueden usar. */
  async list(ctx: OrgContext): Promise<AdminInvitation[]> {
    const rows = await this.db.org(ctx.org.id, (tx) =>
      tx
        .select()
        .from(invitations)
        .where(and(gt(invitations.expiresAt, new Date()), lt(invitations.uses, invitations.maxUses)))
        .orderBy(desc(invitations.createdAt)),
    );
    return rows.map(({ id, role, note, uses, maxUses, expiresAt, createdAt }) => ({
      id,
      role,
      note,
      uses,
      maxUses,
      expiresAt: expiresAt.toISOString(),
      createdAt: createdAt.toISOString(),
    }));
  }

  async cancel(ctx: OrgContext, id: string): Promise<void> {
    await this.db.org(ctx.org.id, async (tx) => {
      const [invitation] = await tx.delete(invitations).where(eq(invitations.id, id)).returning();
      if (!invitation) throw notFound('Esa invitación ya no existe.');
      await audit(tx, ctx, `anuló una invitación de ${roleLabels[invitation.role].toLowerCase()}`);
    });
  }
}
