import { type FieldValues, type MyAccount, mergeFieldValues } from '@innovaverso/contracts';
import { Injectable } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import { type OrgContext, staff } from '../core/context.js';
import { Database } from '../core/database.js';
import { forbidden } from '../core/errors.js';
import { LiveBus } from '../core/live-bus.js';
import { memberships } from '../database/schema.js';
import { readDetails } from '../fields/details.js';
import { renameMember } from '../teams/team-members.js';

/** Lo que cada persona ve y cambia de sí misma dentro de una organización. */
@Injectable()
export class MyAccountService {
  constructor(
    private readonly db: Database,
    private readonly live: LiveBus,
  ) {}

  show({ member, user }: OrgContext): MyAccount {
    const { displayName, username, details } = member!;
    return { displayName, login: username ?? user!.email, hasUsername: username !== null, details };
  }

  async update(ctx: OrgContext, input: { displayName: string; details: FieldValues }): Promise<void> {
    const { id, displayName, details: saved } = ctx.member!;
    const renamed = input.displayName !== displayName;
    if (renamed && !ctx.event.nameChanges && !staff(ctx))
      throw forbidden('names_locked', 'La organización no deja cambiar los nombres.');
    const fields = ctx.fields.person;
    // Lo obligatorio se exige a quien participa, no a quien organiza.
    const details = readDetails(fields, mergeFieldValues(fields, saved, input.details), {
      allowMissing: staff(ctx),
    });
    await this.db.org(ctx.org.id, async (tx) => {
      await tx.update(memberships).set({ details }).where(eq(memberships.id, id));
      if (!renamed) return;
      await renameMember(tx, ctx, id, input.displayName);
      await this.live.publish(tx, ctx.org.id, { type: 'scoreboard' });
    });
  }
}
