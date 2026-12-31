import {
  type Announcement,
  type AnnouncementInput,
  announcementSchema,
  idSchema,
} from '@innovaverso/contracts';
import { Body, Controller, Delete, Get, HttpCode, Param, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { and, desc, eq } from 'drizzle-orm';
import { Access } from '../core/access.js';
import { audit } from '../core/audit.js';
import { Org, type OrgContext } from '../core/context.js';
import { Database } from '../core/database.js';
import { notFound } from '../core/errors.js';
import { LiveBus } from '../core/live-bus.js';
import { announcements } from '../database/schema.js';

@ApiTags('Avisos')
@Controller('o/:slug')
@Access('player')
export class AnnouncementsController {
  constructor(
    private readonly db: Database,
    private readonly live: LiveBus,
  ) {}

  @Get('announcements')
  async list(@Org() ctx: OrgContext): Promise<Announcement[]> {
    const rows = await this.db.org(ctx.org.id, (tx) =>
      tx
        .select()
        .from(announcements)
        .where(eq(announcements.eventId, ctx.event.id))
        .orderBy(desc(announcements.createdAt)),
    );
    return rows.map(({ id, title, body, createdAt }) => ({ id, title, body, at: createdAt.toISOString() }));
  }

  /** Publica un aviso: aparece al momento en la pantalla de quienes están conectados. */
  @Post('admin/announcements')
  @HttpCode(204)
  @Access('admin')
  async create(
    @Org() ctx: OrgContext,
    @Body({ schema: announcementSchema }) body: AnnouncementInput,
  ): Promise<void> {
    await this.db.org(ctx.org.id, async (tx) => {
      const [row] = await tx
        .insert(announcements)
        .values({ orgId: ctx.org.id, eventId: ctx.event.id, ...body })
        .returning();
      await audit(tx, ctx, `publicó el aviso «${body.title}»`);
      await this.live.publish(tx, ctx.org.id, { type: 'announcement', id: row!.id, title: body.title });
    });
  }

  @Delete('admin/announcements/:id')
  @HttpCode(204)
  @Access('admin')
  async remove(@Org() ctx: OrgContext, @Param('id', { schema: idSchema }) id: string): Promise<void> {
    await this.db.org(ctx.org.id, async (tx) => {
      const [row] = await tx
        .delete(announcements)
        .where(and(eq(announcements.id, id), eq(announcements.eventId, ctx.event.id)))
        .returning();
      if (!row) throw notFound('Ese aviso ya no existe.');
      await audit(tx, ctx, `borró el aviso «${row.title}»`);
    });
  }
}
