import { type ChallengeModule, modulesSchema } from '@innovaverso/contracts';
import { Body, Controller, Get, HttpCode, Put } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { z } from 'zod';
import { Access } from '../core/access.js';
import { audit } from '../core/audit.js';
import { Org, type OrgContext } from '../core/context.js';
import { Database } from '../core/database.js';
import { LiveBus } from '../core/live-bus.js';
import { listModules, saveModules } from './modules.js';

@ApiTags('Administrar retos')
@Controller('o/:slug/admin/modules')
@Access('author')
export class ModulesController {
  constructor(
    private readonly db: Database,
    private readonly live: LiveBus,
  ) {}

  @Get()
  list(@Org() ctx: OrgContext): Promise<ChallengeModule[]> {
    return this.db.org(ctx.org.id, (tx) => listModules(tx, ctx.event.id));
  }

  @Put()
  @HttpCode(204)
  async save(
    @Org() ctx: OrgContext,
    @Body({ schema: modulesSchema }) body: z.output<typeof modulesSchema>,
  ): Promise<void> {
    await this.db.org(ctx.org.id, async (tx) => {
      await saveModules(tx, ctx, body.modules);
      await audit(tx, ctx, 'cambió los módulos de retos');
      await this.live.publish(tx, ctx.org.id, { type: 'challenges' });
    });
  }
}
