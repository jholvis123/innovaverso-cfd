import { z } from 'zod';
import { idSchema, lineSchema } from './common.js';
import type { Division } from './events.js';
import { type FieldValues, fieldValuesSchema } from './fields.js';

export const createTeamSchema = z.object({
  name: lineSchema(2, 40),
  divisionId: idSchema.optional(),
  details: fieldValuesSchema.optional(),
});
export type CreateTeamInput = z.input<typeof createTeamSchema>;

export const joinTeamSchema = z.object({ code: lineSchema(4, 20) });
export type JoinTeamInput = z.input<typeof joinTeamSchema>;

/** Lo que puede cambiar quien encabeza el equipo. */
export const myTeamUpdateSchema = z.object({
  name: lineSchema(2, 40).optional(),
  /** Pasa el equipo a otra de sus personas. */
  captainId: idSchema.optional(),
  details: fieldValuesSchema.optional(),
});
export type MyTeamUpdate = z.input<typeof myTeamUpdateSchema>;

export interface TeamCard {
  id: string;
  name: string;
  division: Division | null;
  members: number;
  points: number;
  position: number | null;
}

export interface TeamSolve {
  challengeId: string;
  name: string;
  category: string;
  points: number;
  at: string;
  /** Quién envió la respuesta. */
  by: string;
}

export interface TeamAward {
  id: string;
  points: number;
  reason: string;
  at: string;
}

/** Un dato público, tal como se lee. */
export interface Fact {
  label: string;
  value: string;
}

export interface TeamDetail extends TeamCard {
  facts: Fact[];
  people: { id: string; name: string; isCaptain: boolean }[];
  solves: TeamSolve[];
  /** Cuántos más resolvió, de módulos que quien pregunta no ve. */
  otherSolves: number;
  awards: TeamAward[];
}

export interface TeamStanding {
  points: number;
  position: number | null;
  /** Equipos que hay en el marcador. */
  totalTeams: number;
}

export interface MyTeam extends TeamDetail, TeamStanding {
  joinCode: string;
  isCaptain: boolean;
  /** Puntos gastados en pistas. */
  hintsCost: number;
  /** Ya envió respuestas: desde entonces solo la organización cambia quién lo forma. */
  started: boolean;
  details: FieldValues;
}

export interface PersonCard {
  id: string;
  name: string;
  team: { id: string; name: string } | null;
}

/** Lo que los demás participantes ven de una persona. */
export interface PersonProfile extends PersonCard {
  facts: Fact[];
  /** Lo que resolvió ella, dentro de su equipo. */
  solves: Omit<TeamSolve, 'by'>[];
  /** Cuántos más resolvió, de módulos que quien pregunta no ve. */
  otherSolves: number;
  /** Lo que valen hoy todos ellos. */
  points: number;
}
