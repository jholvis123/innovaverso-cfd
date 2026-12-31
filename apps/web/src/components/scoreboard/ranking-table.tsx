'use client';

import { type EventMode, formatNumber, type Scoreboard, type ScoreboardTeam } from '@innovaverso/contracts';
import Link from 'next/link';
import { Table, Th } from '@/components/ui/table';
import { cn } from '@/lib/cn';
import { formatAgo } from '@/lib/time';

export interface RankedTeam extends ScoreboardTeam {
  /** Puesto dentro de la división elegida. */
  place: number | null;
}

export function RankingTable(props: {
  board: Scoreboard;
  teams: RankedTeam[];
  mode: EventMode;
  now: number;
  ownId: string | undefined;
  followedId?: string | undefined;
  /** Se ve también el puesto general, porque la lista muestra una sola división. */
  showOverall?: boolean;
  /** Los nombres llevan a la ficha de cada equipo. */
  linked: boolean;
  large?: boolean;
}) {
  const { board, teams, mode, now, ownId, followedId, showOverall, linked, large } = props;
  const total = board.categories.reduce((sum, category) => sum + category.challenges.length, 0);
  const noun = mode === 'teams' ? 'Equipo' : 'Participante';
  return (
    <Table
      caption="Puestos"
      className={cn('sm:min-w-[720px]', large && 'text-xl')}
      head={
        <>
          <Th className="w-18 sm:w-[13%] sm:pl-5">Puesto</Th>
          <Th className="sm:w-[29%]">{noun}</Th>
          <Th className="w-[30%] max-sm:hidden">Retos resueltos por categoría</Th>
          <Th className="w-[16%] max-sm:hidden">Último acierto</Th>
          <Th className="w-20 text-right sm:w-[12%] sm:pr-5">Puntos</Th>
        </>
      }
    >
      {teams.map((team) => {
        const own = team.id === ownId;
        return (
          <tr key={team.id} className={cn(own && 'bg-good-soft')}>
            <td className="h-13 sm:pl-5">
              <span className="display text-[21px] leading-[1.1]">
                {team.place ? `${team.place}.º` : '–'}
              </span>
              {showOverall && team.position && (
                <span className="text-muted text-sm max-sm:block sm:ml-1.5">{team.position}.º general</span>
              )}
            </td>
            <th scope="row" className="font-bold">
              <span className="flex flex-wrap items-center gap-x-2.5">
                {linked ? (
                  <Link
                    href={`/equipos/${team.id}`}
                    className="flex min-h-11 items-center underline decoration-field underline-offset-[5px] wrap-anywhere hover:decoration-accent"
                  >
                    {team.name}
                  </Link>
                ) : (
                  <span className="wrap-anywhere">{team.name}</span>
                )}
                {own ? (
                  <Tag className="bg-good text-bg">{mode === 'teams' ? 'Tu equipo' : 'Tú'}</Tag>
                ) : (
                  team.id === followedId && <Tag className="bg-soft">En el gráfico</Tag>
                )}
              </span>
              <span className="block pb-2 font-normal text-muted text-sm sm:hidden">
                {team.solved.length} de {total} retos
                {team.lastGainAt && `, ${formatAgo(team.lastGainAt, now).toLowerCase()}`}
              </span>
            </th>
            <td className="max-sm:hidden">
              <span className="flex items-center gap-3.5">
                <SolvedDots board={board} solved={team.solved} own={own} />
                <span className="whitespace-nowrap">
                  {team.solved.length} de {total}
                </span>
              </span>
            </td>
            <td className="whitespace-nowrap max-sm:hidden">
              {team.lastGainAt ? (
                formatAgo(team.lastGainAt, now)
              ) : (
                <span className="text-muted">Ninguno</span>
              )}
            </td>
            <td className="text-right sm:pr-5">
              <span className="display text-[21px] leading-[1.1]">{formatNumber(team.points)}</span>
            </td>
          </tr>
        );
      })}
    </Table>
  );
}

const Tag = ({ className, children }: { className: string; children: React.ReactNode }) => (
  <span className={cn('whitespace-nowrap rounded-[9px] px-2.5 py-0.5 font-semibold text-sm', className)}>
    {children}
  </span>
);

/** Un punto por reto, agrupados por categoría. */
function SolvedDots({ board, solved, own }: { board: Scoreboard; solved: string[]; own: boolean }) {
  const done = new Set(solved);
  return (
    <span aria-hidden className="flex max-w-65 flex-wrap gap-x-2.5 gap-y-1">
      {board.categories.map((category) => (
        <span key={category.name} title={category.name} className="flex flex-wrap gap-1">
          {category.challenges.map((challenge) => (
            <span
              key={challenge.id}
              title={challenge.name}
              className={cn(
                'size-2.5 rounded-full border-[1.5px]',
                !done.has(challenge.id)
                  ? 'border-field'
                  : own
                    ? 'border-good bg-good'
                    : 'border-accent bg-accent',
              )}
            />
          ))}
        </span>
      ))}
    </span>
  );
}
