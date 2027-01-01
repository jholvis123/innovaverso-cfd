'use client';

import { type Fact, formatNumber, plural, type TeamDetail, type TeamSolve } from '@innovaverso/contracts';
import { Crown } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { useOrg } from '@/components/org-context';
import { Panel, PanelTitle } from '@/components/ui/panel';
import { Table, Th } from '@/components/ui/table';
import { formatAgo } from '@/lib/time';
import { useNow } from '@/lib/use-now';

/** Personas, retos resueltos y puntos extra de un equipo. */
export function TeamProfile(props: {
  team: TeamDetail;
  /** Lo que puede hacer con cada persona quien encabeza el equipo. */
  actions?: (person: TeamDetail['people'][number]) => ReactNode;
  children?: ReactNode;
}) {
  const { team, actions, children } = props;
  const { event } = useOrg();
  const inTeams = event.mode === 'teams';
  const categories = countByCategory(team.solves);
  return (
    <div className="wrap grid items-start gap-6 lg:grid-cols-[1fr_360px]">
      <SolvesPanel solves={team.solves} others={team.otherSolves} withPerson={inTeams} />
      <div className="flex min-w-0 flex-col gap-6">
        {children}
        {inTeams && (
          <Panel>
            <PanelTitle>Personas</PanelTitle>
            <ul className="mt-3 flex flex-col gap-2.5">
              {team.people.map((person) => (
                <li key={person.id} className="flex flex-wrap items-center gap-x-2">
                  <Link
                    href={`/usuarios/${person.id}`}
                    className="underline decoration-field underline-offset-[5px] wrap-anywhere hover:decoration-accent"
                  >
                    {person.name}
                  </Link>
                  {person.isCaptain && (
                    <span title="Encabeza el equipo" className="text-accent">
                      <Crown aria-hidden className="size-4.5" />
                      <span className="sr-only">(encabeza el equipo)</span>
                    </span>
                  )}
                  {actions?.(person)}
                </li>
              ))}
            </ul>
          </Panel>
        )}
        <FactsPanel facts={team.facts} />
        {categories.length > 0 && (
          <Panel>
            <PanelTitle>Por categoría</PanelTitle>
            <ul className="tnum mt-3 flex flex-col gap-2">
              {categories.map(([name, count]) => (
                <li key={name} className="flex justify-between gap-4">
                  <span>{name}</span>
                  <span className="font-bold">{count}</span>
                </li>
              ))}
            </ul>
          </Panel>
        )}
        {team.awards.length > 0 && (
          <Panel>
            <PanelTitle>Puntos de la organización</PanelTitle>
            <ul className="mt-3 flex flex-col gap-3">
              {team.awards.map((award) => (
                <li key={award.id} className="flex justify-between gap-4">
                  <span className="min-w-0 wrap-anywhere">{award.reason}</span>
                  <span className="tnum flex-none font-bold">
                    {award.points > 0 ? '+' : '−'}
                    {formatNumber(Math.abs(award.points))}
                  </span>
                </li>
              ))}
            </ul>
          </Panel>
        )}
      </div>
    </div>
  );
}

/** Datos que la organización decidió mostrar a todos. */
export function FactsPanel({ facts }: { facts: Fact[] }) {
  if (facts.length === 0) return null;
  return (
    <Panel>
      <PanelTitle>Datos</PanelTitle>
      <dl className="mt-2">
        {facts.map(({ label, value }) => (
          <div
            key={label}
            className="flex flex-wrap justify-between gap-x-6 border-line border-t py-2 first:border-t-0"
          >
            <dt className="text-muted">{label}</dt>
            <dd className="font-semibold wrap-anywhere">{value}</dd>
          </div>
        ))}
      </dl>
    </Panel>
  );
}

type Solve = Omit<TeamSolve, 'by'> & { by?: string };

export function SolvesPanel(props: {
  solves: Solve[];
  /** Cuántos más resolvió, de módulos que no puede ver quien mira. */
  others: number;
  withPerson?: boolean;
}) {
  const { solves, others, withPerson } = props;
  const now = useNow(useOrg().now, 30_000);
  return (
    <Panel>
      <PanelTitle>Retos resueltos</PanelTitle>
      {solves.length === 0 ? (
        others === 0 && <p className="mt-3 text-muted">Todavía ninguno.</p>
      ) : (
        <Table
          bare
          caption="Retos resueltos"
          className="mt-2"
          head={
            <>
              <Th>Reto</Th>
              <Th className="max-sm:hidden">Categoría</Th>
              {withPerson && <Th className="max-sm:hidden">Quién</Th>}
              <Th className="max-sm:hidden">Cuándo</Th>
              <Th className="text-right">Puntos</Th>
            </>
          }
        >
          {solves.map((solve) => (
            <tr key={solve.challengeId}>
              <th scope="row" className="font-semibold">
                <Link
                  href={`/retos?reto=${solve.challengeId}`}
                  className="underline decoration-field underline-offset-[5px] hover:decoration-accent"
                >
                  {solve.name}
                </Link>
                <span className="mt-0.5 block font-normal text-muted text-sm sm:hidden">
                  {withPerson ? `${solve.category}, ${solve.by}` : solve.category}
                  <span className="block">{formatAgo(solve.at, now)}</span>
                </span>
              </th>
              <td className="max-sm:hidden">{solve.category}</td>
              {withPerson && <td className="max-sm:hidden">{solve.by}</td>}
              <td className="whitespace-nowrap max-sm:hidden">{formatAgo(solve.at, now)}</td>
              <td className="text-right font-bold">{formatNumber(solve.points)}</td>
            </tr>
          ))}
        </Table>
      )}
      {others > 0 && (
        <p className="mt-3 text-muted">
          {solves.length > 0 && 'Y '}
          {plural(others, 'reto', 'retos')} {solves.length > 0 && 'más '}de módulos que no ves.
        </p>
      )}
    </Panel>
  );
}

function countByCategory(solves: TeamDetail['solves']): [string, number][] {
  const counts = new Map<string, number>();
  for (const { category } of solves) counts.set(category, (counts.get(category) ?? 0) + 1);
  return [...counts].sort(([, a], [, b]) => b - a);
}
