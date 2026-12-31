import { z } from 'zod';
import { idSchema, lineSchema } from './common.js';
import type { Division } from './events.js';

export const createTeamSchema = z.object({
  name: lineSchema(2, 40),
  divisionId: idSchema.optional(),
});
export type CreateTeamInput = z.input<typeof createTeamSchema>;

export const joinTeamSchema = z.object({ code: lineSchema(4, 20) });
export type JoinTeamInput = z.input<typeof joinTeamSchema>;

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

export interface TeamDetail extends TeamCard {
  people: { id: string; name: string; isCaptain: boolean }[];
  solves: TeamSolve[];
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
}

export interface PersonCard {
  id: string;
  name: string;
  team: { id: string; name: string } | null;
}
