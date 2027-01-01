import type { LiveMessage, LiveNotice, Scoreboard } from '@innovaverso/contracts';
import { Controller, Get, type MessageEvent, Query, Sse } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  concatMap,
  defer,
  filter,
  finalize,
  interval,
  map,
  merge,
  type Observable,
  takeUntil,
  timer,
} from 'rxjs';
import { z } from 'zod';
import { Access } from '../core/access.js';
import { Org, type OrgContext, staff } from '../core/context.js';
import { Directory } from '../core/directory.js';
import { forbidden } from '../core/errors.js';
import { LiveBus, type LiveEnvelope } from '../core/live-bus.js';
import { frozenAt } from '../events/event-view.js';
import { ScoreboardService } from './scoreboard.service.js';

const querySchema = z.object({ live: z.enum(['0', '1']).default('0') });

const minute = 60_000;
/** Milisegundos de plazo por cada persona conectada: unas cien vuelven a preguntar por segundo. */
const waitPerViewer = 20;
const [shortestWait, longestWait] = [1000, 15_000];

@ApiTags('Marcador')
@Controller('o/:slug')
@Access('public')
export class ScoreboardController {
  /** Conexiones en vivo abiertas en cada organización. */
  private readonly viewers = new Map<string, number>();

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

  /** Avisos en vivo. La conexión se renueva cada varios minutos, y con ella el permiso. */
  @Sse('live')
  stream(@Org() ctx: OrgContext): Observable<MessageEvent> {
    requireAudience(ctx);
    const messages = this.live.messages.pipe(
      filter((envelope) => envelope.orgId === ctx.org.id),
      concatMap(async (envelope): Promise<LiveNotice | null> => {
        const message = await this.messageFor(ctx, envelope);
        return message && { ...message, within: this.within(ctx, envelope.teamId) };
      }),
      filter((notice) => notice !== null),
      map((data): MessageEvent => ({ data })),
    );
    // Un latido frecuente evita que los servidores intermedios cierren una conexión callada.
    const heartbeat = interval(25_000).pipe(map((): MessageEvent => ({ type: 'ping', data: '' })));
    return defer(() => {
      this.count(ctx.org.id, 1);
      // Al azar, para que no se renueven a la vez todas las que se abrieron al empezar el evento.
      const renewal = timer((8 + Math.random() * 4) * minute);
      return merge(messages, heartbeat).pipe(
        takeUntil(renewal),
        finalize(() => this.count(ctx.org.id, -1)),
      );
    });
  }

  private count(orgId: string, change: 1 | -1): void {
    const total = (this.viewers.get(orgId) ?? 0) + change;
    if (total > 0) this.viewers.set(orgId, total);
    else this.viewers.delete(orgId);
  }

  /** Lo del propio equipo se ve enseguida, y quien organiza no espera. */
  private within(ctx: OrgContext, teamId: string | undefined): number {
    if (staff(ctx) || (teamId && teamId === ctx.participant?.team?.id)) return shortestWait;
    const viewers = this.viewers.get(ctx.org.id) ?? 0;
    return Math.min(Math.max(viewers * waitPerViewer, shortestWait), longestWait);
  }

  /**
   * Lo que se le cuenta a esta persona. Con el marcador congelado, nada de los aciertos ajenos:
   * adelantarían el resultado. Si el reto no es para su división, solo que los puntos cambiaron.
   */
  private async messageFor(
    ctx: OrgContext,
    { message, teamId, teamOnly, divisionIds }: LiveEnvelope,
  ): Promise<LiveMessage | null> {
    if (message.type !== 'scoreboard' && message.type !== 'solve') return message;
    const team = ctx.participant?.team;
    if (staff(ctx) || (teamId && teamId === team?.id)) return message;
    if (teamOnly) return null;
    const state = await this.directory.find(ctx.org.slug);
    if (!state || frozenAt(state.event)) return null;
    const isForThem = !divisionIds || (team?.divisionId && divisionIds.includes(team.divisionId));
    return isForThem ? message : { type: 'scoreboard' };
  }
}

function requireAudience(ctx: OrgContext): void {
  const member = ctx.member && !ctx.member.blocked;
  if (!member && !ctx.event.publicScoreboard)
    throw forbidden('members_only', 'Entra con tu cuenta para ver el marcador.');
}
