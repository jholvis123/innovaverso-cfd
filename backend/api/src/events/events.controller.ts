import {
  type AdminEvent,
  copyEventSchema,
  type EventListItem,
  eventSettingsSchema,
  idSchema,
} from '@innovaverso/contracts';
import { Body, Controller, Get, HttpCode, Param, Post, Put } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { Access } from '../core/access.js';
import { Org, type OrgContext } from '../core/context.js';
import { EventsService } from './events.service.js';

const pauseSchema = z.object({ paused: z.boolean() });

@ApiTags('Administrar eventos')
@Controller('o/:slug/admin')
@Access('admin')
export class AdminEventsController {
  constructor(private readonly events: EventsService) {}

  // Los ajustes incluyen el código de inscripción. Solo lo necesita quien administra.
  @Get('event')
  current(@Org() ctx: OrgContext): AdminEvent {
    return this.events.current(ctx);
  }

  @Put('event')
  @HttpCode(204)
  update(
    @Org() ctx: OrgContext,
    @Body({ schema: eventSettingsSchema }) body: z.output<typeof eventSettingsSchema>,
  ): Promise<void> {
    return this.events.update(ctx, body);
  }

  @Post('event/pause')
  @HttpCode(204)
  pause(
    @Org() ctx: OrgContext,
    @Body({ schema: pauseSchema }) body: z.output<typeof pauseSchema>,
  ): Promise<void> {
    return this.events.setPaused(ctx, body.paused);
  }

  @Post('event/unfreeze')
  @HttpCode(204)
  unfreeze(@Org() ctx: OrgContext): Promise<void> {
    return this.events.unfreeze(ctx);
  }

  @Post('event/code')
  @HttpCode(200)
  renewCode(@Org() ctx: OrgContext): Promise<{ joinCode: string }> {
    return this.events.renewCode(ctx);
  }

  @Get('events')
  list(@Org() ctx: OrgContext): Promise<EventListItem[]> {
    return this.events.list(ctx);
  }

  @Post('events')
  @HttpCode(204)
  create(
    @Org() ctx: OrgContext,
    @Body({ schema: copyEventSchema }) body: z.output<typeof copyEventSchema>,
  ): Promise<void> {
    return this.events.create(ctx, body);
  }

  @Post('events/:id/activate')
  @HttpCode(204)
  activate(@Org() ctx: OrgContext, @Param('id', { schema: idSchema }) id: string): Promise<void> {
    return this.events.activate(ctx, id);
  }
}
