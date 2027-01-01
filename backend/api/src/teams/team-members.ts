import { and, asc, eq, inArray, or, sql } from 'drizzle-orm';
import type { OrgContext } from '../core/context.js';
import type { Tx } from '../core/database.js';
import { awards, events, memberships, participants, submissions, teams } from '../database/schema.js';
import { createTeam, type NewTeamOptions, renameTeam } from './create-team.js';

/** Inscribe a alguien en el evento actual. En uno individual estrena su equipo de una sola persona. */
export async function enroll(
  tx: Tx,
  ctx: OrgContext,
  member: { id: string; displayName: string },
  divisionId?: string | null,
  options?: NewTeamOptions,
): Promise<void> {
  const team =
    ctx.event.mode === 'individual'
      ? await createTeam(tx, ctx, { name: member.displayName, divisionId }, options)
      : null;
  await tx.insert(participants).values({
    orgId: ctx.org.id,
    eventId: ctx.event.id,
    membershipId: member.id,
    teamId: team?.id ?? null,
    isCaptain: team !== null,
  });
}

/** Cambia el nombre de una persona. En un evento individual, también el que aparece en el marcador. */
export async function renameMember(
  tx: Tx,
  ctx: OrgContext,
  id: string,
  displayName: string,
  nameField = 'displayName',
): Promise<void> {
  await tx.update(memberships).set({ displayName }).where(eq(memberships.id, id));
  if (ctx.event.mode !== 'individual') return;
  const [participant] = await tx
    .select({ teamId: participants.teamId })
    .from(participants)
    .where(and(eq(participants.membershipId, id), eq(participants.eventId, ctx.event.id)));
  if (participant?.teamId) await renameTeam(tx, participant.teamId, displayName, nameField);
}

export async function leaveTeam(tx: Tx, participantId: string, teamId: string): Promise<void> {
  await tx
    .update(participants)
    .set({ teamId: null, isCaptain: false })
    .where(eq(participants.id, participantId));
  await tidyTeams(tx, [teamId]);
}

/**
 * Ordena los equipos de los que salió alguien. Si se fue quien lo encabezaba, sigue quien lleva más
 * tiempo. El que quedó vacío desaparece, salvo que tenga respuestas o puntos de un evento por equipos.
 */
export async function tidyTeams(tx: Tx, teamIds: string[]): Promise<void> {
  if (teamIds.length === 0) return;
  const people = await tx
    .select({ id: participants.id, teamId: participants.teamId, isCaptain: participants.isCaptain })
    .from(participants)
    .where(inArray(participants.teamId, teamIds))
    .orderBy(asc(participants.createdAt), asc(participants.id));
  const byTeam = teamIds.map((teamId) => ({
    teamId,
    members: people.filter((person) => person.teamId === teamId),
  }));
  const next = byTeam.flatMap(({ members }) =>
    members.some((person) => person.isCaptain) ? [] : members.slice(0, 1).map((person) => person.id),
  );
  if (next.length > 0)
    await tx.update(participants).set({ isCaptain: true }).where(inArray(participants.id, next));

  const empty = byTeam.flatMap(({ teamId, members }) => (members.length === 0 ? teamId : []));
  if (empty.length === 0) return;
  const exists = (table: typeof submissions | typeof awards) =>
    sql`exists (select 1 from ${table} where ${table.teamId} = ${teams.id})`;
  await tx
    .delete(teams)
    .where(
      and(
        inArray(teams.id, empty),
        or(
          sql`(select ${events.mode} from ${events} where ${events.id} = ${teams.eventId}) = 'individual'`,
          sql`not (${exists(submissions)} or ${exists(awards)})`,
        ),
      ),
    );
}
