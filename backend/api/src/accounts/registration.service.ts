import {
  emailSchema,
  type InvitationInfo,
  isStaff,
  type Join,
  normalizeCode,
  playerPasswordSchema,
  type Role,
  staffPasswordSchema,
} from '@innovaverso/contracts';
import { Injectable } from '@nestjs/common';
import { and, eq, gt, isNull, lt, sql } from 'drizzle-orm';
import type { Request, Response } from 'express';
import type { OrgContext } from '../core/context.js';
import { Database, type Tx } from '../core/database.js';
import { badField, conflict, forbidden, notFound } from '../core/errors.js';
import { Limits } from '../core/limits.js';
import { LiveBus } from '../core/live-bus.js';
import { hashToken } from '../core/secrets.js';
import {
  accounts,
  invitations,
  memberships,
  participants,
  passwordLinks,
  sessions,
} from '../database/schema.js';
import { requireNotEnded } from '../events/event-view.js';
import { createTeam } from '../teams/create-team.js';
import { AuthService } from './auth.service.js';

const quarterHour = 15 * 60;

@Injectable()
export class RegistrationService {
  constructor(
    private readonly db: Database,
    private readonly auth: AuthService,
    private readonly limits: Limits,
    private readonly live: LiveBus,
  ) {}

  /** Entra en una organización con correo o con el usuario propio de esa organización. */
  async signIn(request: Request, response: Response, ctx: OrgContext, identifier: string, password: string) {
    const email = identifier.includes('@') ? identifier : AuthService.usernameEmail(ctx.org.id, identifier);
    await this.signInWithEmail(request, response, email, password);
  }

  async signInWithEmail(request: Request, response: Response, email: string, password: string) {
    const message = 'Demasiados intentos de entrar.';
    // Por cuenta y por dirección. En un aula, muchas personas comparten la misma dirección de internet.
    const accountKey = `entrar:${email}:${request.ip}`;
    await this.limits.hit(accountKey, 10, quarterHour, message);
    await this.limits.hit(`entrar:${request.ip}`, 300, quarterHour, message);
    await this.auth.signIn(request, response, email, password);
    await this.limits.clear(accountKey);
  }

  /** Crea la cuenta si hace falta, la membresía y la inscripción en el evento, todo o nada. */
  async join(request: Request, response: Response, ctx: OrgContext, input: Join): Promise<void> {
    if (ctx.member?.blocked) throw forbidden('blocked', 'La organización bloqueó tu acceso.');
    if (ctx.participant) throw conflict('already_joined', 'Ya participas en este evento.');
    await this.limits.hit(`inscribir:${request.ip}`, 300, quarterHour, 'Demasiadas inscripciones seguidas.');
    if (!input.invitation) await this.checkRegistration(request, ctx, input);

    const role = input.invitation ? (await this.invitation(ctx, input.invitation)).role : 'player';
    const account = ctx.user ? null : this.newAccount(ctx, input, role);
    const passwordHash = account && (await this.auth.hashPassword(account.password));
    await this.db.org(ctx.org.id, async (tx) => {
      if (input.invitation) await this.useInvitation(tx, input.invitation);
      const userId =
        ctx.user?.id ??
        (await this.auth.createUser(
          tx,
          { ...account!, passwordHash: passwordHash! },
          account!.username ? 'username' : 'email',
        ));
      await this.enroll(tx, ctx, input, { userId, role, username: account?.username ?? null });
    });
    if (account) await this.auth.signIn(request, response, account.email, account.password);
  }

  async invitation(ctx: OrgContext, token: string): Promise<InvitationInfo> {
    const invitation = await this.db.org(ctx.org.id, (tx) => this.findInvitation(tx, token));
    return { role: invitation.role, expiresAt: invitation.expiresAt.toISOString() };
  }

  /** Contraseña nueva con un enlace de la organización, para quien entra sin correo. */
  async setPassword(ctx: OrgContext, token: string, password: string): Promise<void> {
    const hash = await this.auth.hashPassword(password);
    await this.db.org(ctx.org.id, async (tx) => {
      const [link] = await tx
        .update(passwordLinks)
        .set({ usedAt: new Date() })
        .where(
          and(
            eq(passwordLinks.tokenHash, hashToken(token)),
            isNull(passwordLinks.usedAt),
            gt(passwordLinks.expiresAt, new Date()),
          ),
        )
        .returning();
      if (!link) throw notFound('Ese enlace ya se usó o venció. Pide otro a la organización.');
      const [member] = await tx.select().from(memberships).where(eq(memberships.id, link.membershipId));
      await tx
        .update(accounts)
        .set({ password: hash, updatedAt: new Date() })
        .where(eq(accounts.userId, member!.userId));
      await tx.delete(sessions).where(eq(sessions.userId, member!.userId));
    });
  }

  /** Quién puede inscribirse sin invitación, según los ajustes del evento. */
  private async checkRegistration(request: Request, ctx: OrgContext, input: Join): Promise<void> {
    requireNotEnded(ctx);
    if (ctx.member && isStaff(ctx.member.role))
      throw conflict('staff', 'Organizas este evento, así que no compites en él.');
    switch (ctx.event.registration) {
      case 'open':
        return;
      case 'code':
        if (normalizeCode(input.code ?? '') === ctx.event.joinCode) return;
        await this.limits.hit(
          `codigo:${ctx.org.id}:${request.ip}`,
          50,
          quarterHour,
          'Demasiados códigos incorrectos.',
        );
        throw badField(
          'code',
          input.code
            ? 'Ese código no es correcto. Revísalo con la organización.'
            : 'Escribe el código de acceso.',
        );
      case 'invite':
        throw forbidden(
          'invitation_required',
          'Para entrar necesitas un enlace de invitación de la organización.',
        );
      case 'closed':
        throw forbidden('registration_closed', 'Las inscripciones están cerradas.');
    }
  }

  private async useInvitation(tx: Tx, token: string): Promise<void> {
    const invitation = await this.findInvitation(tx, token);
    const [used] = await tx
      .update(invitations)
      .set({ uses: sql`${invitations.uses} + 1` })
      .where(and(eq(invitations.id, invitation.id), lt(invitations.uses, invitations.maxUses)))
      .returning({ id: invitations.id });
    if (!used) throw notFound('Esa invitación ya se usó.');
  }

  private newAccount(ctx: OrgContext, input: Join, role: Role) {
    const staff = isStaff(role);
    const password = (staff ? staffPasswordSchema : playerPasswordSchema).safeParse(input.password);
    if (!password.success) throw badField('password', password.error.issues[0]!.message);
    // Solo se puede entrar sin correo a los eventos con código: es la opción para colegios.
    const canUseUsername = !staff && ctx.event.registration === 'code' && !input.invitation;
    if (input.username && canUseUsername) {
      const email = AuthService.usernameEmail(ctx.org.id, input.username);
      return { name: input.displayName, email, password: password.data, username: input.username };
    }
    const email = emailSchema.safeParse(input.email);
    if (!email.success)
      throw badField(
        canUseUsername ? 'username' : 'email',
        canUseUsername ? 'Escribe un usuario' : 'Escribe tu correo',
      );
    return { name: input.displayName, email: email.data, password: password.data, username: null };
  }

  private async enroll(
    tx: Tx,
    ctx: OrgContext,
    input: Join,
    person: { userId: string; role: Role; username: string | null },
  ) {
    const values = { displayName: input.displayName, role: person.role };
    const [member] = await tx
      .insert(memberships)
      .values({ orgId: ctx.org.id, userId: person.userId, username: person.username, ...values })
      // Quien ya pertenecía conserva su rol, salvo que la invitación le dé uno mayor.
      .onConflictDoUpdate({
        target: [memberships.orgId, memberships.userId],
        set: isStaff(person.role) ? values : { displayName: values.displayName },
      })
      .returning();
    if (isStaff(member!.role)) return;

    let teamId: string | null = null;
    if (ctx.event.mode === 'individual')
      teamId = (
        await createTeam(tx, ctx, { name: input.displayName, divisionId: input.divisionId }, 'displayName')
      ).id;
    await tx.insert(participants).values({
      orgId: ctx.org.id,
      eventId: ctx.event.id,
      membershipId: member!.id,
      teamId,
      isCaptain: teamId !== null,
    });
    if (teamId) await this.live.publish(tx, ctx.org.id, { type: 'scoreboard' });
  }

  private async findInvitation(tx: Tx, token: string) {
    const [invitation] = await tx
      .select()
      .from(invitations)
      .where(and(eq(invitations.tokenHash, hashToken(token)), gt(invitations.expiresAt, new Date())));
    if (!invitation || invitation.uses >= invitation.maxUses)
      throw notFound('Esa invitación ya se usó o venció. Pide otra.');
    return invitation;
  }
}
