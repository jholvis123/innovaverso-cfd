'use client';

import { normalizeText, type Scoreboard } from '@innovaverso/contracts';
import { useMemo } from 'react';
import { useLiveData } from '@/components/live/live-provider';
import { useOrg } from '@/components/org-context';
import type { RankedTeam } from './ranking-table';

export function useScoreboard(
  initial: Scoreboard,
  { live = false, longest = Number.POSITIVE_INFINITY } = {},
) {
  const { slug } = useOrg();
  const [board] = useLiveData(
    `/o/${slug}/scoreboard${live ? '?live=1' : ''}`,
    initial,
    ['scoreboard', 'challenges', 'event'],
    longest,
  );
  return board;
}

/** Equipos de una división, con su puesto dentro de ella. */
export function useRanking(board: Scoreboard, divisionId: string, search: string) {
  const division = useMemo(() => {
    let place = 0;
    const division: RankedTeam[] = board.teams
      .filter((team) => !divisionId || team.divisionId === divisionId)
      .map((team) => {
        if (team.position !== null) place += 1;
        return { ...team, place: team.position === null ? null : place };
      });
    return division;
  }, [board, divisionId]);
  const text = normalizeText(search.trim());
  const found = useMemo(
    () => (text ? division.filter((team) => normalizeText(team.name).includes(text)) : division),
    [division, text],
  );
  return { division, found };
}
