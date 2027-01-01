import { type CustomField, customFieldsSchema } from '@innovaverso/contracts';
import { Body, Controller, HttpCode, Put } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { eq, inArray, sql } from 'drizzle-orm';
import type { z } from 'zod';
import { Access } from '../core/access.js';
import { audit } from '../core/audit.js';
import { Org, type OrgContext } from '../core/context.js';
import { Database, type Tx } from '../core/database.js';
import { Directory } from '../core/directory.js';
import { conflict } from '../core/errors.js';
import { LiveBus } from '../core/live-bus.js';
import { customFields, memberships, teams } from '../database/schema.js';

type Input = z.output<typeof customFieldsSchema>;

@ApiTags('Administrar personas')
@Controller('o/:slug/admin/fields')
@Access('admin')
export class FieldsController {
  constructor(
    private readonly db: Database,
    private readonly live: LiveBus,
    private readonly directory: Directory,
  ) {}

  /** Qué datos se piden al inscribirse. Quitar uno borra también lo que se contestó. */
  @Put()
  @HttpCode(204)
  async save(@Org() ctx: OrgContext, @Body({ schema: customFieldsSchema }) body: Input): Promise<void> {
    await this.db.org(ctx.org.id, async (tx) => {
      await this.saveList(tx, ctx, 'person', ctx.fields.person, body.person);
      await this.saveList(tx, ctx, 'team', ctx.fields.team, body.team);
      await audit(tx, ctx, 'cambió los datos que se piden al inscribirse');
      await this.live.publish(tx, ctx.org.id, { type: 'event' });
    });
    await this.directory.forget(ctx.org.id);
  }

  private async saveList(
    tx: Tx,
    ctx: OrgContext,
    owner: 'person' | 'team',
    saved: CustomField[],
    list: Input['person'],
  ): Promise<void> {
    const kept = new Set(list.map(({ id }) => id));
    const removed = saved.map(({ id }) => id).filter((id) => !kept.has(id));
    if (removed.length > 0) {
      await tx.delete(customFields).where(inArray(customFields.id, removed));
      const table = owner === 'person' ? memberships : teams;
      for (const id of removed)
        await tx
          .update(table)
          .set({ details: sql`${table.details} - ${id}::text` })
          .where(sql`${table.details} ? ${id}`);
    }
    for (const [position, { id, ...field }] of list.entries()) {
      // Las opciones solo tienen sentido en una lista.
      const values = { ...field, position, options: field.kind === 'choice' ? field.options : [] };
      if (!id) {
        await tx.insert(customFields).values({ orgId: ctx.org.id, owner, ...values });
        continue;
      }
      const known = saved.find((item) => item.id === id);
      if (!known) throw conflict('field_gone', 'Uno de esos datos ya no existe. Recarga la página.');
      if (known.kind !== field.kind)
        throw conflict(
          'kind_locked',
          `«${known.label}» ya tiene respuestas de otro tipo. Quítalo y crea un dato nuevo.`,
        );
      await tx.update(customFields).set(values).where(eq(customFields.id, id));
    }
  }
}
