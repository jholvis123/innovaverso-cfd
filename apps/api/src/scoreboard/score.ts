import {
  challengeValue,
  type ScoreboardLine,
  type ScoreboardTeam,
  type ScoringRule,
} from '@innovaverso/contracts';

export interface ScoreInput {
  /** Un equipo oculto o sancionado suma sus puntos, pero no aparece ni hace bajar el valor de los retos. */
  teams: { id: string; name: string; divisionId: string | null; ranked: boolean }[];
  challenges: (ScoringRule & { id: string })[];
  solves: { challengeId: string; teamId: string; createdAt: Date }[];
  awards: { teamId: string; points: number; createdAt: Date }[];
  unlocks: { teamId: string; cost: number; createdAt: Date }[];
  /** Solo cuenta lo que pasó hasta este momento: así funciona el marcador congelado. */
  until: Date | null;
}

export interface Score {
  teams: ScoreboardTeam[];
  /** Equipos fuera del marcador. */
  unranked: ScoreboardTeam[];
  timeline: ScoreboardLine[];
  /** Puntos que vale cada reto y cuántos equipos lo resolvieron. */
  challenges: Map<string, { points: number; solves: number }>;
}

const topSize = 10;

/**
 * Calcula el marcador completo a partir de lo que pasó en el evento. Los puntos no se guardan en
 * ninguna tabla: siempre salen de los aciertos, los premios y las pistas, así que no se desajustan.
 */
export function computeScore(input: ScoreInput): Score {
  const inTime = (row: { createdAt: Date }) => !input.until || row.createdAt <= input.until;
  const isRanked = new Map(input.teams.map((team) => [team.id, team.ranked]));
  const solves = input.solves.filter((solve) => inTime(solve) && isRanked.has(solve.teamId));

  const solvesByChallenge = countBy(
    solves.filter((solve) => isRanked.get(solve.teamId)),
    (solve) => solve.challengeId,
  );
  const challenges = new Map(
    input.challenges.map((challenge) => {
      const count = solvesByChallenge.get(challenge.id) ?? 0;
      return [challenge.id, { points: challengeValue(challenge, count), solves: count }];
    }),
  );

  type Change = { at: Date; points: number; gain: boolean; challengeId?: string };
  const changes = new Map<string, Change[]>(input.teams.map((team) => [team.id, []]));
  for (const { teamId, challengeId, createdAt } of solves) {
    const value = challenges.get(challengeId);
    if (value) changes.get(teamId)!.push({ at: createdAt, points: value.points, gain: true, challengeId });
  }
  for (const { teamId, points, createdAt } of input.awards.filter(inTime))
    changes.get(teamId)?.push({ at: createdAt, points, gain: points > 0 });
  for (const { teamId, cost, createdAt } of input.unlocks.filter(inTime))
    if (cost > 0) changes.get(teamId)?.push({ at: createdAt, points: -cost, gain: false });

  const rows = input.teams.map(({ ranked, ...team }) => {
    const list = changes.get(team.id)!.sort((a, b) => a.at.getTime() - b.at.getTime());
    const lastGain = list.findLast((change) => change.gain)?.at;
    return {
      list,
      ranked,
      lastGain: lastGain?.getTime() ?? Number.POSITIVE_INFINITY,
      team: {
        ...team,
        position: null as number | null,
        points: list.reduce((total, change) => total + change.points, 0),
        solved: list.flatMap((change) => change.challengeId ?? []),
        lastGainAt: lastGain?.toISOString() ?? null,
      },
    };
  });

  // Más puntos primero. En un empate va delante quien llegó antes; el nombre solo ordena a quien no suma.
  rows.sort(
    (a, b) =>
      b.team.points - a.team.points ||
      a.lastGain - b.lastGain ||
      a.team.name.localeCompare(b.team.name, 'es'),
  );
  const listed = rows.filter((row) => row.ranked);
  const scoring = listed.filter((row) => row.lastGain !== Number.POSITIVE_INFINITY);
  scoring.forEach((row, index) => {
    row.team.position = index + 1;
  });
  const resting = listed.filter((row) => row.lastGain === Number.POSITIVE_INFINITY);

  const timeline = scoring.slice(0, topSize).map(({ team, list }) => {
    let points = 0;
    return {
      teamId: team.id,
      steps: list.map((change) => {
        points += change.points;
        return { at: change.at.toISOString(), points };
      }),
    };
  });
  return {
    teams: [...scoring, ...resting].map((row) => row.team),
    unranked: rows.filter((row) => !row.ranked).map((row) => row.team),
    timeline,
    challenges,
  };
}

function countBy<T>(rows: T[], key: (row: T) => string): Map<string, number> {
  const counts = new Map<string, number>();
  for (const row of rows) counts.set(key(row), (counts.get(key(row)) ?? 0) + 1);
  return counts;
}
