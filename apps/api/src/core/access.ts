import { hasRole, type Role } from '@innovaverso/contracts';
import { type CanActivate, type ExecutionContext, Injectable, SetMetadata } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { and, eq } from 'drizzle-orm';
import type { Request } from 'express';
import { AuthService } from '../accounts/auth.service.js';
import { memberships, participants, teams } from '../database/schema.js';
import type { AppRequest, OrgContext, SessionUser } from './context.js';
import { Database } from './database.js';
import { Directory } from './directory.js';
import { ApiError, forbidden, notFound } from './errors.js';

/**
 * Quién puede usar una ruta:
 *  - `public`: cualquiera, incluso sin cuenta;
 *  - `session`: una persona con la sesión abierta;
 *  - un rol: quien lo tenga en esa organización, o uno superior.
 */
type AccessLevel = 'public' | 'session' | Role;
const ACCESS = 'access';
export const Access = (level: AccessLevel) => SetMetadata(ACCESS, level);

@Injectable()
export class AccessGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly auth: AuthService,
    private readonly directory: Directory,
    private readonly db: Database,
  ) {}

  async canActivate(host: ExecutionContext): Promise<boolean> {
    const level = this.reflector.getAllAndOverride<AccessLevel | undefined>(ACCESS, [
      host.getHandler(),
      host.getClass(),
    ]);
    // Una ruta nueva sin permiso declarado queda cerrada, no abierta.
    if (!level) throw forbidden('forbidden', 'Esta ruta no tiene un permiso declarado.');

    const request = host.switchToHttp().getRequest<AppRequest>();
    rejectOtherSites(request);
    request.user = await this.auth.currentUser(request);

    const slug = request.params.slug;
    if (typeof slug === 'string') request.org = await this.loadContext(slug, request.user);
    if (level === 'public') return true;
    if (!request.user) throw new ApiError(401, 'signed_out', 'Entra con tu cuenta para continuar.');
    if (level === 'session') return true;

    const member = request.org?.member;
    if (!member) throw forbidden('not_member', 'Todavía no perteneces a esta organización.');
    if (member.blocked)
      throw forbidden('blocked', 'La organización bloqueó tu acceso. Habla con quien organiza el evento.');
    if (!hasRole(member.role, level)) throw forbidden('forbidden', 'No tienes permiso para hacer esto.');
    return true;
  }

  private async loadContext(slug: string, user: SessionUser | null): Promise<OrgContext> {
    const state = await this.directory.find(slug);
    if (!state) throw notFound('No hay ninguna página en esta dirección.');
    if (!user) return { ...state, user, member: null, participant: null };
    return this.db.org(state.org.id, async (tx) => {
      const [row] = await tx
        .select()
        .from(memberships)
        .leftJoin(
          participants,
          and(eq(participants.membershipId, memberships.id), eq(participants.eventId, state.event.id)),
        )
        .leftJoin(teams, eq(teams.id, participants.teamId))
        .where(eq(memberships.userId, user.id));
      const participant = row?.participants && {
        id: row.participants.id,
        isCaptain: row.participants.isCaptain,
        team: row.teams,
      };
      return { ...state, user, member: row?.memberships ?? null, participant: participant ?? null };
    });
  }
}

/**
 * Defensa contra CSRF: un cambio solo se acepta si sale de la misma dirección que lo recibe. Importa
 * aquí más que en otros sitios, porque todas las organizaciones comparten el dominio principal.
 */
function rejectOtherSites(request: Request): void {
  if (['GET', 'HEAD', 'OPTIONS'].includes(request.method)) return;
  const { origin } = request.headers;
  const site = request.headers['sec-fetch-site'];
  const host = request.headers['x-forwarded-host'] ?? request.headers.host;
  const sameOrigin = origin
    ? URL.canParse(origin) && new URL(origin).host === host
    : !site || site === 'same-origin';
  if (!sameOrigin) throw forbidden('other_site', 'La petición viene de otra página.');
}
