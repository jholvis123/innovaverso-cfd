import { type CustomFields, type Division, isStaff, missingFields, type Role } from '@innovaverso/contracts';
import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';
import type { divisions, events, memberships, organizations, teams } from '../database/schema.js';

export type OrgRow = typeof organizations.$inferSelect;
export type EventRow = typeof events.$inferSelect;
export type DivisionRow = typeof divisions.$inferSelect;
export type MemberRow = typeof memberships.$inferSelect;
export type TeamRow = typeof teams.$inferSelect;

export interface SessionUser {
  id: string;
  name: string;
  email: string;
}

export interface ParticipantContext {
  id: string;
  isCaptain: boolean;
  team: TeamRow | null;
}

/** Quién hace la petición y en qué organización. Lo prepara el control de acceso antes de cada acción. */
export interface OrgContext {
  org: OrgRow;
  event: EventRow;
  divisions: Division[];
  fields: CustomFields;
  user: SessionUser | null;
  member: MemberRow | null;
  participant: ParticipantContext | null;
}

export type AppRequest = Request & { user: SessionUser | null; org?: OrgContext };

/** La organización y la persona de la petición. */
export const Org = createParamDecorator((_: unknown, host: ExecutionContext): OrgContext => {
  const { org } = host.switchToHttp().getRequest<AppRequest>();
  if (!org) throw new Error('Esta ruta no pertenece a una organización');
  return org;
});

export const CurrentUser = createParamDecorator(
  (_: unknown, host: ExecutionContext): SessionUser | null =>
    host.switchToHttp().getRequest<AppRequest>().user,
);

export const staff = (ctx: OrgContext): boolean => isStaff(ctx.member?.role as Role | undefined);

/** El mismo mensaje para un equipo o, si cada quien compite por su cuenta, para la persona. */
export const forMode = ({ event }: OrgContext, team: string, person: string): string =>
  event.mode === 'teams' ? team : person;

/** Participa, pero le faltan datos que la organización pide a todas las personas. */
export const isIncomplete = ({ participant, member, fields }: OrgContext): boolean =>
  participant !== null && missingFields(fields.person, member!.details).length > 0;
