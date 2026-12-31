import type { Scoreboard } from '@innovaverso/contracts';
import { Controller, Get, type MessageEvent, Query, Sse } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { concatMap, filter, interval, map, merge, type Observable, takeUntil, timer } from 'rxjs';
import { z } from 'zod';
import { Access } from '../core/access.js';
import { Org, type OrgContext, staff } from '../core/context.js';
import { Directory } from '../core/directory.js';
import { forbidden } from '../core/errors.js';
import { LiveBus, type LiveEnvelope } from '../core/live-bus.js';
import { frozenAt } from '../events/event-view.js';
import { ScoreboardService } from './scoreboard.service.js';

const querySchema = z.object({ live: z.enum(['0', '1']).default('0') });

@ApiTags('Marcador')
@Controller('o/:slug')
@Access('public')
export class ScoreboardController {
  constructor(
    private readonly scoreboard: ScoreboardService,
    private readonly live: LiveBus,
    private readonly directory: Directory,
  ) {}

  /** Con `live=1`, quien organiza ve los puntos reales aunque el marcador esté congelado. */
  @Get('scoreboard')
  show(
    @Org() ctx: OrgContext,
    @Query({ schema: querySchema }) query: z.output<typeof querySchema>,
  ): Promise<Scoreboard> {
    requireAudience(ctx);
    return this.scoreboard.scoreboard(ctx, query.live === '1' && staff(ctx));
  }

  /** Avisos en vivo. La conexión se renueva cada 10 minutos, y con ella el permiso. */
  @Sse('live')
  stream(@Org() ctx: OrgContext): Observable<MessageEvent> {
    requireAudience(ctx);
    const messages = this.live.messages.pipe(
      filter((envelope) => envelope.orgId === ctx.org.id),
      concatMap(async (envelope) => ((await this.canSee(ctx, envelope)) ? envelope.message : null)),
      filter((message) => message !== null),
      map((message): MessageEvent => ({ data: message })),
    );
    // Un latido frecuente evita que los servidores intermedios cierren una conexión callada.
    const heartbeat = interval(25_000).pipe(map((): MessageEvent => ({ type: 'ping', data: '' })));
    return merge(messages, heartbeat).pipe(takeUntil(timer(10 * 60_000)));
  }

  /** Con el marcador congelado no se avisa de los aciertos ajenos: adelantarían el resultado. */
  private async canSee(ctx: OrgContext, { message, teamId }: LiveEnvelope): Promise<boolean> {
    if (message.type !== 'scoreboard' && message.type !== 'solve') return true;
    if (staff(ctx) || (teamId && teamId === ctx.participant?.team?.id)) return true;
    const state = await this.directory.find(ctx.org.slug);
    return !!state && !frozenAt(state.event);
  }
}

function requireAudience(ctx: OrgContext): void {
  const member = ctx.member && !ctx.member.blocked;
  if (!member && !ctx.event.publicScoreboard)
    throw forbidden('members_only', 'Entra con tu cuenta para ver el marcador.');
}
