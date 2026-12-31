import {
  type AdminInvitation,
  type AdminPerson,
  type InvitationInput,
  isStaff,
  type Page,
  plural,
  type Role,
  roleLabels,
  type SecretLink,
} from '@innovaverso/contracts';
import { Injectable } from '@nestjs/common';
import { and, asc, desc, eq, gt, ilike, lt, or, sql } from 'drizzle-orm';
import { audit } from '../core/audit.js';
import { Config } from '../core/config.js';
import type { MemberRow, OrgContext } from '../core/context.js';
import { Database, type Tx } from '../core/database.js';
import { badField, conflict, forbidden, notFound } from '../core/errors.js';
import { LiveBus } from '../core/live-bus.js';
import { newToken } from '../core/secrets.js';
import {
  invitations,
  memberships,
  participants,
  passwordLinks,
  submissions,
  teams,
  users,
} from '../database/schema.js';
import { TeamsService } from '../teams/teams.service.js';

const pageSize = 50;
const hour = 60 * 60 * 1000;

interface PersonChanges {
  role?: Role | undefined;
  blocked?: boolean | undefined;
  displayName?: string | undefined;
  teamId?: string | null | undefined;
}

@Injectable()
export class PeopleService {
  constructor(
    private readonly db: Database,
    private readonly teams: TeamsService,
    private readonly live: LiveBus,
    private readonly config: Config,
  ) {}

  list(ctx: OrgContext, query: { page: number; search: string }): Promise<Page<AdminPerson>> {
    const like = `%${query.search.replace(/[\\%_]/g, '\\$&')}%`;
    const filter = query.search
      ? or(
          ilike(memberships.displayName, like),
          ilike(memberships.username, like),
          ilike(users.email, like),
          ilike(teams.name, like),
        )
      : undefined;
    return this.db.org(ctx.org.id, async (tx) => {
      const rows = await tx
        .select({
          member: memberships,
          email: users.email,
          participantId: participants.id,
          teamId: teams.id,
          team: teams.name,
        })
        .from(memberships)
        .innerJoin(users, eq(users.id, memberships.userId))
        .leftJoin(
          participants,
          and(eq(participants.membershipId, memberships.id), eq(participants.eventId, ctx.event.id)),
        )
        .leftJoin(teams, eq(teams.id, participants.teamId))
        .where(filter)
        .orderBy(
          desc(sql`array_position(array['player','author','admin','owner'], ${memberships.role})`),
          asc(memberships.displayName),
        )
        .limit(pageSize)
        .offset((query.page - 1) * pageSize);
      const [count] = await tx
        .select({ total: sql<number>`count(*)::int` })
        .from(memberships)
        .innerJoin(users, eq(users.id, memberships.userId))
        .leftJoin(
          participants,
          and(eq(participants.membershipId, memberships.id), eq(participants.eventId, ctx.event.id)),
        )
        .leftJoin(teams, eq(teams.id, participants.teamId))
        .where(filter);
      return {
        items: rows.map(({ member, email, participantId, teamId, team }) => ({
          id: member.id,
          name: member.displayName,
          login: member.username ?? email,
          role: member.role,
          blocked: member.blocked,
          team: teamId && team ? { id: teamId, name: team } : null,
          joinedAt: member.createdAt.toISOString(),
          enrolled: participantId !== null,
          hasUsername: member.username !== null,
        })),
        total: count!.total,
        page: query.page,
        pageSize,
      };
    });
  }

  async update(ctx: OrgContext, id: string, changes: PersonChanges): Promise<void> {
    await this.db.org(ctx.org.id, async (tx) => {
      const member = await this.findManageable(tx, ctx, id);
      if (changes.role && changes.role !== member.role) await this.changeRole(tx, ctx, member, changes.role);
      if (changes.blocked !== undefined && changes.blocked !== member.blocked) {
        await tx.update(memberships).set({ blocked: changes.blocked }).where(eq(memberships.id, id));
        await audit(tx, ctx, `${changes.blocked ? 'bloqueó' : 'desbloqueó'} a ${member.displayName}`);
      }
      if (changes.displayName && changes.displayName !== member.displayName) {
        await tx.update(memberships).set({ displayName: changes.displayName }).where(eq(memberships.id, id));
        await audit(tx, ctx, `cambió el nombre de ${member.displayName} a ${changes.displayName}`);
      }
      if (changes.teamId !== undefined) await this.moveToTeam(tx, ctx, member, changes.teamId);
    });
  }

  /** Enlace de un solo uso para crear una contraseña nueva. Solo para cuentas sin correo, que son de esta organización. */
  async passwordLink(ctx: OrgContext, id: string): Promise<SecretLink> {
    const { token, hash } = newToken();
    const expiresAt = new Date(Date.now() + 24 * hour);
    await this.db.org(ctx.org.id, async (tx) => {
      const member = await this.findManageable(tx, ctx, id);
      if (!member.username)
        throw forbidden(
          'has_email',
          'Esta persona entra con su correo: solo ella puede cambiar su contraseña.',
        );
      await tx.delete(passwordLinks).where(eq(passwordLinks.membershipId, id));
      await tx
        .insert(passwordLinks)
        .values({ orgId: ctx.org.id, membershipId: id, tokenHash: hash, expiresAt });
      await audit(tx, ctx, `creó un enlace de contraseña para ${member.displayName}`);
    });
    return {
      url: this.config.orgUrl(ctx.org.slug, `/contrasena#${token}`),
      expiresAt: expiresAt.toISOString(),
    };
  }

  async invite(ctx: OrgContext, input: InvitationInput): Promise<SecretLink> {
    if (input.role === 'admin' && ctx.member!.role !== 'owner')
      throw forbidden('owner_only', 'Solo quien es propietario puede invitar administradores.');
    const { token, hash } = newToken();
    const expiresAt = new Date(Date.now() + input.days * 24 * hour);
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

  async invitations(ctx: OrgContext): Promise<AdminInvitation[]> {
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

  async cancelInvitation(ctx: OrgContext, id: string): Promise<void> {
    await this.db.org(ctx.org.id, async (tx) => {
      const [invitation] = await tx.delete(invitations).where(eq(invitations.id, id)).returning();
      if (!invitation) throw notFound('Esa invitación ya no existe.');
      await audit(tx, ctx, `anuló una invitación de ${roleLabels[invitation.role].toLowerCase()}`);
    });
  }

  /** Nadie cambia su propia cuenta desde aquí, y solo el propietario toca a los administradores. */
  private async findManageable(tx: Tx, ctx: OrgContext, id: string): Promise<MemberRow> {
    const [member] = await tx.select().from(memberships).where(eq(memberships.id, id)).for('update');
    if (!member) throw notFound('Esa persona ya no está en la organización.');
    if (member.id === ctx.member!.id)
      throw forbidden('own_account', 'No puedes cambiar tus propios permisos.');
    if (['admin', 'owner'].includes(member.role) && ctx.member!.role !== 'owner')
      throw forbidden('owner_only', 'Solo quien es propietario puede cambiar a otro administrador.');
    return member;
  }

  private async changeRole(tx: Tx, ctx: OrgContext, member: MemberRow, role: Role): Promise<void> {
    if (['admin', 'owner'].includes(role) && ctx.member!.role !== 'owner')
      throw forbidden('owner_only', 'Solo quien es propietario puede dar ese permiso.');
    // Quien crea o ve las respuestas deja de competir.
    if (isStaff(role)) {
      if (member.username)
        throw conflict(
          'needs_email',
          'Para dar permisos hace falta una cuenta con correo. Envíale una invitación.',
        );
      const [participant] = await tx
        .select()
        .from(participants)
        .where(eq(participants.membershipId, member.id));
      if (participant) {
        if ((await tx.$count(submissions, eq(submissions.membershipId, member.id))) > 0)
          throw conflict(
            'already_played',
            'Esta persona ya envió respuestas como participante. Dale permisos en el próximo evento.',
          );
        if (participant.teamId) await this.teams.removeFromTeam(tx, participant.id, participant.teamId);
        await tx.delete(participants).where(eq(participants.id, participant.id));
        await this.live.publish(tx, ctx.org.id, { type: 'scoreboard' });
      }
    }
    await tx.update(memberships).set({ role }).where(eq(memberships.id, member.id));
    await audit(tx, ctx, `cambió el rol de ${member.displayName} a ${roleLabels[role].toLowerCase()}`);
  }

  private async moveToTeam(tx: Tx, ctx: OrgContext, member: MemberRow, teamId: string | null): Promise<void> {
    if (ctx.event.mode === 'individual')
      throw conflict('individual_event', 'En este evento cada persona participa por su cuenta.');
    const [participant] = await tx
      .select()
      .from(participants)
      .where(and(eq(participants.membershipId, member.id), eq(participants.eventId, ctx.event.id)));
    if (!participant) throw conflict('not_enrolled', 'Esa persona todavía no se inscribió en este evento.');
    if (participant.teamId === teamId) return;
    if (participant.teamId) await this.teams.removeFromTeam(tx, participant.id, participant.teamId);
    let name = 'ningún equipo';
    if (teamId) {
      const [team] = await tx
        .select()
        .from(teams)
        .where(and(eq(teams.id, teamId), eq(teams.eventId, ctx.event.id)))
        .for('update');
      if (!team) throw badField('teamId', 'Ese equipo ya no existe.');
      const size = await tx.$count(participants, eq(participants.teamId, teamId));
      if (size >= ctx.event.maxTeamSize) throw conflict('team_full', `«${team.name}» ya está completo.`);
      await tx
        .update(participants)
        .set({ teamId, isCaptain: size === 0 })
        .where(eq(participants.id, participant.id));
      name = `«${team.name}»`;
    }
    await audit(tx, ctx, `pasó a ${member.displayName} a ${name}`);
    await this.live.publish(tx, ctx.org.id, { type: 'scoreboard' });
  }
}
