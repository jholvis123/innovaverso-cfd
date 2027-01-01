import {
  type AdminPerson,
  type AdminPersonDetail,
  type Credentials,
  type CustomField,
  type FieldValues,
  fieldText,
  isStaff,
  missingFields,
  type newPersonSchema,
  type Page,
  type PersonFilter,
  plural,
  type Role,
  roleLabels,
  type SecretLink,
} from '@innovaverso/contracts';
import { Injectable } from '@nestjs/common';
import { and, asc, desc, eq, ilike, inArray, isNotNull, isNull, or, type SQL, sql } from 'drizzle-orm';
import type { z } from 'zod';
import { AuthService } from '../accounts/auth.service.js';
import { audit } from '../core/audit.js';
import { Config } from '../core/config.js';
import type { MemberRow, OrgContext } from '../core/context.js';
import { Database, type Tx } from '../core/database.js';
import { badField, conflict, forbidden, notFound } from '../core/errors.js';
import { LiveBus } from '../core/live-bus.js';
import { newCode, newToken } from '../core/secrets.js';
import {
  accounts,
  challenges,
  invitations,
  memberships,
  participants,
  passwordLinks,
  sessions,
  submissions,
  teams,
  users,
} from '../database/schema.js';
import { readDetails } from '../fields/details.js';
import { type Cell, toCsv } from '../reports/csv.js';
import { ScoreboardService } from '../scoreboard/scoreboard.service.js';
import { checkDivision } from '../teams/create-team.js';
import { progressOf } from '../teams/progress.js';
import { enroll, leaveTeam, renameMember, tidyTeams } from '../teams/team-members.js';
import { makePassword, makeUsername } from './new-accounts.js';

const pageSize = 50;
const hour = 60 * 60 * 1000;

type NewPerson = z.output<typeof newPersonSchema>;
type PlannedPerson = NewPerson & { username: string; password: string; details: FieldValues };

interface PersonChanges {
  role?: Role | undefined;
  blocked?: boolean | undefined;
  displayName?: string | undefined;
  username?: string | undefined;
  teamId?: string | null | undefined;
  details?: FieldValues | undefined;
}

@Injectable()
export class PeopleService {
  constructor(
    private readonly db: Database,
    private readonly auth: AuthService,
    private readonly scoreboard: ScoreboardService,
    private readonly live: LiveBus,
    private readonly config: Config,
  ) {}

  async list(
    ctx: OrgContext,
    query: { page: number; search: string; filter: PersonFilter },
  ): Promise<Page<AdminPerson>> {
    const where = and(matching(query.search), chosen(query.filter, ctx.fields.person));
    return this.db.org(ctx.org.id, async (tx) => {
      const rows = await this.find(tx, ctx, where)
        .orderBy(...order)
        .limit(pageSize)
        .offset((query.page - 1) * pageSize);
      return {
        items: rows.map((row) => personView(ctx, row)),
        total: await tx.$count(this.find(tx, ctx, where).as('people')),
        page: query.page,
        pageSize,
      };
    });
  }

  async detail(ctx: OrgContext, id: string): Promise<AdminPersonDetail> {
    const score = await this.scoreboard.score(ctx, true);
    return this.db.org(ctx.org.id, async (tx) => {
      const [row] = await this.find(tx, ctx, eq(memberships.id, id));
      if (!row) throw gone();
      return {
        ...personView(ctx, row),
        details: row.member.details,
        progress: row.participantId
          ? await progressOf(tx, ctx, score, { membershipId: id }, row.team?.divisionId ?? null)
          : null,
      };
    });
  }

  /** Todas las personas con sus datos, para abrir en una hoja de cálculo. */
  async csv(ctx: OrgContext): Promise<string> {
    const rows = await this.db.org(ctx.org.id, (tx) => this.find(tx, ctx).orderBy(...order));
    const { person, team } = ctx.fields;
    const teamFields = ctx.event.mode === 'teams' ? team : [];
    const texts = (fields: CustomField[], values: FieldValues | null): Cell[] =>
      fields.map((field) => (values ? fieldText(field, values[field.id]) : ''));
    return toCsv(
      [
        'Nombre',
        'Usuario o correo',
        'Permiso',
        'Estado',
        'Equipo',
        'División',
        ...person.map((field) => field.label),
        ...teamFields.map((field) => `${field.label} (equipo)`),
      ],
      rows.map(({ member, email, participantId, team }) => [
        member.displayName,
        member.username ?? email,
        roleLabels[member.role],
        member.blocked ? 'Bloqueada' : participantId ? 'Inscrita' : 'Sin inscribir',
        team?.name ?? '',
        ctx.divisions.find((division) => division.id === team?.divisionId)?.name ?? '',
        ...texts(person, member.details),
        ...texts(teamFields, team?.details ?? null),
      ]),
    );
  }

  /**
   * Crea cuentas con usuario y contraseña, y las inscribe. Todo o nada: con un error en una fila no se
   * crea ninguna. Devuelve las contraseñas, que después ya no se pueden ver.
   */
  async create(ctx: OrgContext, list: NewPerson[]): Promise<Credentials[]> {
    const people = await this.plan(ctx, list);
    // Calcular las contraseñas tarda. Un ensayo que se deshace encuentra antes los errores de la base.
    await this.db.rehearse(ctx.org.id, (tx) => this.insert(tx, ctx, people, []));
    const hashes = await this.auth.hashPasswords(people.map(({ password }) => password));
    return this.db.org(ctx.org.id, async (tx) => {
      const ids = await this.insert(tx, ctx, people, hashes);
      await audit(
        tx,
        ctx,
        people.length === 1
          ? `añadió a ${people[0]!.displayName}`
          : `añadió a ${people.length} personas con una lista`,
      );
      await this.live.publish(tx, ctx.org.id, { type: 'scoreboard' });
      return people.map(({ displayName, username, password, team }) => ({
        id: ids.get(username)!,
        name: displayName,
        username,
        password,
        team: team ?? null,
      }));
    });
  }

  async update(ctx: OrgContext, id: string, changes: PersonChanges): Promise<void> {
    const { role, blocked, displayName, username, teamId } = changes;
    const details =
      changes.details && readDetails(ctx.fields.person, changes.details, { allowMissing: true });
    await this.db.org(ctx.org.id, async (tx) => {
      const [member] = await this.findManageable(tx, ctx, [id]);
      const name = member!.displayName;
      if (role && role !== member!.role) await this.changeRole(tx, ctx, member!, role);
      if (blocked !== undefined && blocked !== member!.blocked)
        await this.setBlocked(tx, ctx, [member!], blocked);
      if (displayName && displayName !== name) {
        await renameMember(tx, ctx, id, displayName);
        await audit(tx, ctx, `cambió el nombre de ${name} a ${displayName}`);
        await this.live.publish(tx, ctx.org.id, { type: 'scoreboard' });
      }
      if (username && username !== member!.username) {
        if (!member!.username) throw badField('username', 'Esta persona entra con su correo.');
        await this.auth.changeUsername(tx, ctx.org.id, member!, username);
        await audit(tx, ctx, `cambió el usuario de ${name} a «${username}»`);
      }
      if (details) {
        await tx.update(memberships).set({ details }).where(eq(memberships.id, id));
        await audit(tx, ctx, `cambió los datos de ${name}`);
      }
      if (teamId !== undefined) await this.moveToTeam(tx, ctx, member!, teamId);
    });
  }

  async block(ctx: OrgContext, ids: string[], blocked: boolean): Promise<void> {
    await this.db.org(ctx.org.id, async (tx) => {
      await this.setBlocked(tx, ctx, await this.findManageable(tx, ctx, ids), blocked);
    });
  }

  /**
   * Borra personas con sus respuestas: el equipo pierde los puntos que consiguieron. Una cuenta con
   * usuario desaparece; una con correo es de su dueña, que solo deja de pertenecer a esta organización.
   */
  async remove(ctx: OrgContext, ids: string[]): Promise<void> {
    await this.db.org(ctx.org.id, async (tx) => {
      const people = await this.findManageable(tx, ctx, ids);
      const seats = await tx
        .selectDistinct({ teamId: participants.teamId })
        .from(participants)
        .where(and(inArray(participants.membershipId, ids), isNotNull(participants.teamId)));
      // Lo que escribieron para la organización se queda, sin su nombre.
      await tx.update(challenges).set({ authorId: null }).where(inArray(challenges.authorId, ids));
      await tx.update(invitations).set({ createdBy: null }).where(inArray(invitations.createdBy, ids));
      await tx.delete(memberships).where(inArray(memberships.id, ids));
      const own = people.filter((person) => person.username).map((person) => person.userId);
      if (own.length > 0) await tx.delete(users).where(inArray(users.id, own));
      await tidyTeams(
        tx,
        seats.map((seat) => seat.teamId!),
      );
      await audit(tx, ctx, `borró a ${namesOf(people)}`);
      await this.live.publish(tx, ctx.org.id, { type: 'scoreboard' });
    });
  }

  /** Contraseñas nuevas para cuentas con usuario. Cierra las sesiones que tuvieran abiertas. */
  async newPasswords(ctx: OrgContext, ids: string[]): Promise<Credentials[]> {
    const find = async (tx: Tx) => {
      const people = await this.findManageable(tx, ctx, ids);
      const withEmail = people.find((person) => !person.username);
      if (withEmail) throw hasEmail(withEmail);
      return people;
    };
    await this.db.org(ctx.org.id, find);
    const passwords = ids.map(makePassword);
    const hashes = await this.auth.hashPasswords(passwords);
    return this.db.org(ctx.org.id, async (tx) => {
      const people = await find(tx);
      for (const [index, { userId }] of people.entries())
        await tx
          .update(accounts)
          .set({ password: hashes[index]!, updatedAt: new Date() })
          .where(eq(accounts.userId, userId));
      await tx.delete(sessions).where(
        inArray(
          sessions.userId,
          people.map((person) => person.userId),
        ),
      );
      await tx.delete(passwordLinks).where(inArray(passwordLinks.membershipId, ids));
      await audit(tx, ctx, `creó una contraseña nueva para ${namesOf(people)}`);
      const rows = await this.find(tx, ctx, inArray(memberships.id, ids));
      return people.map(({ id, displayName, username }, index) => ({
        id,
        name: displayName,
        username: username!,
        password: passwords[index]!,
        team: rows.find((row) => row.member.id === id)?.team?.name ?? null,
      }));
    });
  }

  /** Inscribe en el evento actual a personas que ya tienen cuenta, por ejemplo las del evento anterior. */
  async enroll(ctx: OrgContext, ids: string[]): Promise<void> {
    await this.db.org(ctx.org.id, async (tx) => {
      const people = await this.findManageable(tx, ctx, ids);
      const organizer = people.find((person) => isStaff(person.role));
      if (organizer)
        throw conflict('staff', `${organizer.displayName} organiza el evento, así que no compite en él.`);
      const enrolled = await tx
        .select({ id: participants.membershipId })
        .from(participants)
        .where(and(inArray(participants.membershipId, ids), eq(participants.eventId, ctx.event.id)));
      const known = new Set(enrolled.map((row) => row.id));
      const missing = people.filter((person) => !known.has(person.id));
      for (const person of missing) await enroll(tx, ctx, person, null, { needsDivision: false });
      if (missing.length === 0) return;
      await audit(tx, ctx, `inscribió a ${namesOf(missing)}`);
      await this.live.publish(tx, ctx.org.id, { type: 'scoreboard' });
    });
  }

  /** Enlace de un solo uso para que una persona sin correo elija una contraseña nueva. */
  async passwordLink(ctx: OrgContext, id: string): Promise<SecretLink> {
    const { token, hash } = newToken();
    const expiresAt = new Date(Date.now() + 24 * hour);
    await this.db.org(ctx.org.id, async (tx) => {
      const [member] = await this.findManageable(tx, ctx, [id]);
      if (!member!.username) throw hasEmail(member!);
      await tx.delete(passwordLinks).where(eq(passwordLinks.membershipId, id));
      await tx
        .insert(passwordLinks)
        .values({ orgId: ctx.org.id, membershipId: id, tokenHash: hash, expiresAt });
      await audit(tx, ctx, `creó un enlace de contraseña para ${member!.displayName}`);
    });
    return {
      url: this.config.orgUrl(ctx.org.slug, `/contrasena#${token}`),
      expiresAt: expiresAt.toISOString(),
    };
  }

  /** Revisa la lista y completa los usuarios y contraseñas que falten. Cada error dice su fila. */
  private async plan(ctx: OrgContext, list: NewPerson[]): Promise<PlannedPerson[]> {
    const rows = await this.db.org(ctx.org.id, (tx) =>
      tx.select({ username: memberships.username }).from(memberships).where(isNotNull(memberships.username)),
    );
    const taken = new Set(rows.map((row) => row.username!));
    for (const [index, { username }] of list.entries()) {
      if (!username) continue;
      if (taken.has(username))
        throw badField(`people.${index}.username`, `El usuario «${username}» ya existe.`);
      taken.add(username);
    }
    return list.map((person, index) => {
      const prefix = `people.${index}.`;
      checkDivision(ctx, person.divisionId, `${prefix}divisionId`);
      if (person.team && ctx.event.mode === 'individual')
        throw badField(`${prefix}team`, 'En este evento cada persona participa por su cuenta.');
      const username = person.username ?? makeUsername(person.displayName, taken);
      taken.add(username);
      return {
        ...person,
        username,
        password: person.password ?? makePassword(),
        details: readDetails(ctx.fields.person, person.details, { allowMissing: true, prefix }),
      };
    });
  }

  /** Guarda las cuentas de una lista ya revisada. Devuelve el identificador de cada usuario. */
  private async insert(
    tx: Tx,
    ctx: OrgContext,
    people: PlannedPerson[],
    hashes: string[],
  ): Promise<Map<string, string>> {
    const userIds = await this.auth.createUsernames(
      tx,
      ctx.org.id,
      people.map(({ displayName, username }, index) => ({
        name: displayName,
        username,
        passwordHash: hashes[index] ?? null,
      })),
    );
    const members = await tx
      .insert(memberships)
      .values(
        people.map(({ displayName, username, details }) => ({
          orgId: ctx.org.id,
          userId: userIds.get(username)!,
          role: 'player' as const,
          displayName,
          username,
          details,
        })),
      )
      .returning({ id: memberships.id, username: memberships.username });
    const ids = new Map(members.map(({ id, username }) => [username!, id]));
    const seats = await this.seats(tx, ctx, people);
    await tx.insert(participants).values(
      people.map(({ username }, index) => ({
        orgId: ctx.org.id,
        eventId: ctx.event.id,
        membershipId: ids.get(username)!,
        teamId: seats[index]!.teamId,
        isCaptain: seats[index]!.isCaptain,
      })),
    );
    return ids;
  }

  /** Equipo de cada persona de la lista. Crea los que no existen: en individual, uno por persona. */
  private async seats(
    tx: Tx,
    ctx: OrgContext,
    people: PlannedPerson[],
  ): Promise<{ teamId: string | null; isCaptain: boolean }[]> {
    const alone = ctx.event.mode === 'individual';
    const key = (name: string) => name.toLowerCase();
    const nameOf = (person: PlannedPerson) => (alone ? person.displayName : person.team);
    const wanted = new Map<string, { name: string; divisionId: string | null }>();
    for (const [index, person] of people.entries()) {
      const name = nameOf(person);
      if (!name) continue;
      const known = wanted.get(key(name));
      if (known && alone) throw repeatedName(index, name);
      if (known) known.divisionId ??= person.divisionId ?? null;
      else wanted.set(key(name), { name, divisionId: person.divisionId ?? null });
    }
    if (wanted.size === 0) return people.map(() => ({ teamId: null, isCaptain: false }));

    const existing = await tx
      .select({ id: teams.id, name: teams.name })
      .from(teams)
      .where(and(eq(teams.eventId, ctx.event.id), inArray(sql`lower(${teams.name})`, [...wanted.keys()])))
      .for('update');
    if (alone && existing.length > 0) {
      const index = people.findIndex((person) => key(person.displayName) === key(existing[0]!.name));
      throw repeatedName(index, existing[0]!.name);
    }
    const found = new Map(existing.map((team) => [key(team.name), { ...team, size: 0 }]));
    const created = [...wanted].filter(([name]) => !found.has(name)).map(([, team]) => team);
    if (created.length > 0) {
      const rows = await tx
        .insert(teams)
        .values(
          created.map((team) => ({
            ...team,
            orgId: ctx.org.id,
            eventId: ctx.event.id,
            joinCode: newCode(),
          })),
        )
        .returning({ id: teams.id, name: teams.name });
      for (const team of rows) found.set(key(team.name), { ...team, size: 0 });
    }
    if (existing.length > 0) {
      const sizes = await tx
        .select({ teamId: participants.teamId, size: sql<number>`count(*)::int` })
        .from(participants)
        .where(
          inArray(
            participants.teamId,
            existing.map((team) => team.id),
          ),
        )
        .groupBy(participants.teamId);
      for (const team of found.values()) team.size = sizes.find((row) => row.teamId === team.id)?.size ?? 0;
    }
    return people.map((person, index) => {
      const name = nameOf(person);
      const team = name && found.get(key(name));
      if (!team) return { teamId: null, isCaptain: false };
      if (!alone && team.size >= ctx.event.maxTeamSize)
        throw badField(
          `people.${index}.team`,
          `«${team.name}» no tiene lugar: cada equipo admite ${plural(ctx.event.maxTeamSize, 'persona', 'personas')}.`,
        );
      team.size += 1;
      return { teamId: team.id, isCaptain: team.size === 1 };
    });
  }

  /** Personas de la organización con su parte en el evento actual. */
  private find(tx: Tx, ctx: OrgContext, where?: SQL) {
    return tx
      .select({ member: memberships, email: users.email, participantId: participants.id, team: teams })
      .from(memberships)
      .innerJoin(users, eq(users.id, memberships.userId))
      .leftJoin(
        participants,
        and(eq(participants.membershipId, memberships.id), eq(participants.eventId, ctx.event.id)),
      )
      .leftJoin(teams, eq(teams.id, participants.teamId))
      .where(where);
  }

  /** Nadie cambia su propia cuenta desde aquí, y solo el propietario toca a los administradores. */
  private async findManageable(tx: Tx, ctx: OrgContext, ids: string[]): Promise<MemberRow[]> {
    const rows = await tx.select().from(memberships).where(inArray(memberships.id, ids)).for('update');
    const people = ids.flatMap((id) => rows.find((row) => row.id === id) ?? []);
    if (people.length < ids.length) throw gone();
    if (people.some((person) => person.id === ctx.member!.id))
      throw forbidden('own_account', 'No puedes cambiar tu propia cuenta desde aquí.');
    if (ctx.member!.role !== 'owner' && people.some((person) => ['admin', 'owner'].includes(person.role)))
      throw forbidden('owner_only', 'Solo quien es propietario puede cambiar a otro administrador.');
    return people;
  }

  private async setBlocked(tx: Tx, ctx: OrgContext, people: MemberRow[], blocked: boolean): Promise<void> {
    const ids = people.map((person) => person.id);
    await tx.update(memberships).set({ blocked }).where(inArray(memberships.id, ids));
    await audit(tx, ctx, `${blocked ? 'bloqueó' : 'desbloqueó'} a ${namesOf(people)}`);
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
      const seats = await tx.select().from(participants).where(eq(participants.membershipId, member.id));
      if (seats.length > 0) {
        if ((await tx.$count(submissions, eq(submissions.membershipId, member.id))) > 0)
          throw conflict(
            'already_played',
            'Esta persona ya envió respuestas como participante. Dale permisos en el próximo evento.',
          );
        await tx.delete(participants).where(eq(participants.membershipId, member.id));
        await tidyTeams(
          tx,
          seats.flatMap((seat) => seat.teamId ?? []),
        );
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
    if (participant.teamId) await leaveTeam(tx, participant.id, participant.teamId);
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

/** Quien más permisos tiene va primero. */
const order = [
  desc(sql`array_position(array['player','author','admin','owner'], ${memberships.role})`),
  asc(memberships.displayName),
  asc(memberships.id),
];

interface PersonRow {
  member: MemberRow;
  email: string;
  participantId: string | null;
  team: typeof teams.$inferSelect | null;
}

const personView = (ctx: OrgContext, { member, email, participantId, team }: PersonRow): AdminPerson => ({
  id: member.id,
  name: member.displayName,
  login: member.username ?? email,
  role: member.role,
  blocked: member.blocked,
  team: team && { id: team.id, name: team.name },
  joinedAt: member.createdAt.toISOString(),
  enrolled: participantId !== null,
  hasUsername: member.username !== null,
  incomplete: participantId !== null && missingFields(ctx.fields.person, member.details).length > 0,
});

function matching(search: string): SQL | undefined {
  if (!search) return;
  const like = `%${search.replace(/[\\%_]/g, '\\$&')}%`;
  return or(
    ilike(memberships.displayName, like),
    ilike(memberships.username, like),
    ilike(users.email, like),
    ilike(teams.name, like),
  );
}

function chosen(filter: PersonFilter, fields: CustomField[]): SQL | undefined {
  const isPlayer = eq(memberships.role, 'player');
  switch (filter) {
    case 'all':
      return;
    case 'staff':
      return sql`not ${isPlayer}`;
    case 'enrolled':
      return isNotNull(participants.id);
    case 'notEnrolled':
      return and(isPlayer, isNull(participants.id));
    case 'noTeam':
      return and(isNotNull(participants.id), isNull(participants.teamId));
    case 'blocked':
      return eq(memberships.blocked, true);
    case 'incomplete': {
      // Las mismas condiciones que `missingFields`, escritas para la base.
      const conditions = fields
        .filter((field) => field.required)
        .map(({ id, kind, options }) => {
          const value = sql`coalesce(${memberships.details} ->> ${id}, '')`;
          return kind === 'choice' ? sql`${value} not in ${options}` : sql`${value} = ''`;
        });
      return and(isNotNull(participants.id), or(...conditions) ?? sql`false`);
    }
  }
}

const namesOf = (people: { displayName: string }[]): string =>
  people.length === 1 ? people[0]!.displayName : `${people.length} personas`;

const gone = () => notFound('Esa persona ya no está en la organización.');
const hasEmail = ({ displayName }: MemberRow) =>
  forbidden('has_email', `${displayName} entra con su correo: solo esa persona puede cambiar su contraseña.`);
const repeatedName = (index: number, name: string) =>
  badField(
    `people.${index}.displayName`,
    `Ya hay otra persona que se llama «${name}» en este evento. Añade algo que las distinga.`,
  );
