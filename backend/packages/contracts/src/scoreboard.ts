import type { Division, EventPhase } from './events.js';

export interface ScoreboardTeam {
  id: string;
  name: string;
  divisionId: string | null;
  /** `null` mientras el equipo no suma puntos. */
  position: number | null;
  points: number;
  /** Retos resueltos, por identificador. */
  solved: string[];
  /** Cuándo sumó puntos por última vez: decide los empates. */
  lastGainAt: string | null;
}

export interface ScoreboardLine {
  teamId: string;
  steps: { at: string; points: number }[];
}

export interface Scoreboard {
  event: { id: string; name: string; phase: EventPhase; startsAt: string; endsAt: string };
  /** El marcador público está congelado y muestra los puntos de esta hora. */
  frozenAt: string | null;
  divisions: Division[];
  categories: { name: string; challenges: { id: string; name: string }[] }[];
  teams: ScoreboardTeam[];
  /** Evolución de los diez primeros. */
  timeline: ScoreboardLine[];
  now: string;
}

/** Avisos que llegan en vivo al navegador. */
export type LiveMessage =
  | { type: 'scoreboard' }
  /** Un acierto: también cambia el marcador, sin necesidad de otro aviso. */
  | { type: 'solve'; challenge: string; team: string; first: boolean }
  | { type: 'challenges' }
  | { type: 'event' }
  | { type: 'announcement'; id: string; title: string };

/**
 * Un aviso como llega a cada navegador. `within` es el plazo, en milisegundos, para volver a pedir los
 * datos: crece con la gente conectada, así un acierto no provoca cientos de consultas a la vez.
 */
export type LiveNotice = LiveMessage & { within: number };
