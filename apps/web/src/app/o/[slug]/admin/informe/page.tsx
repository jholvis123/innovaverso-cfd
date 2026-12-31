import { formatNumber, plural, type Report } from '@innovaverso/contracts';
import { Download } from 'lucide-react';
import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { AdminHeading } from '@/components/admin/admin-heading';
import { SolvedBar } from '@/components/admin/challenge-table';
import { ButtonAnchor } from '@/components/ui/button';
import { Empty } from '@/components/ui/notice';
import { Panel, PanelTitle } from '@/components/ui/panel';
import { Table, Th } from '@/components/ui/table';
import { fetchApi, requireMember } from '@/lib/server-api';
import { formatDuration } from '@/lib/time';

export const metadata: Metadata = { title: 'Informe' };

export default async function ReportPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug, event } = await requireMember((await params).slug, 'author');
  const report = await fetchApi<Report>(`/o/${slug}/admin/report`);
  const byTeams = event.mode === 'teams';
  const { teams, challenges, categories, divisions } = report;
  const files = `/api/v1/o/${slug}/admin/report`;
  return (
    <>
      <AdminHeading
        title="Informe"
        intro={
          event.phase === 'ended'
            ? `Resultados de «${event.name}».`
            : `Resultados de «${event.name}» hasta este momento.`
        }
      >
        <DownloadLink href={`${files}/results.csv`}>Resultados</DownloadLink>
        <DownloadLink href={`${files}/submissions.csv`}>Envíos</DownloadLink>
      </AdminHeading>
      {challenges.length === 0 || teams === 0 ? (
        <Empty>
          {challenges.length === 0
            ? 'El informe se arma con los retos publicados, y todavía no hay ninguno.'
            : 'El informe se arma cuando haya participantes inscritos.'}
        </Empty>
      ) : (
        <div className="flex flex-col gap-5">
          <div className="grid gap-5 lg:grid-cols-2">
            <Panel>
              <PanelTitle>Qué dominan y qué les cuesta</PanelTitle>
              <p className="mt-1 text-muted">
                Aciertos logrados en cada categoría, sobre todos los que eran posibles.
              </p>
              <ul className="mt-4 flex flex-col gap-3.5">
                {[...categories]
                  .sort((a, b) => b.solvedShare - a.solvedShare)
                  .map((category) => (
                    <li key={category.name}>
                      <div className="flex items-baseline justify-between gap-3">
                        <span className="min-w-0 font-semibold wrap-anywhere">
                          {category.name}{' '}
                          <span className="font-normal text-muted text-note">
                            {plural(category.challenges, 'reto', 'retos')}
                          </span>
                        </span>
                        <span className="tnum font-bold">{category.solvedShare} %</span>
                      </div>
                      <span aria-hidden className="mt-1.5 block h-2.5 rounded-full bg-soft">
                        <span
                          className="block h-full rounded-full bg-accent"
                          style={{ width: `${category.solvedShare}%` }}
                        />
                      </span>
                    </li>
                  ))}
              </ul>
            </Panel>
            <Panel>
              <PanelTitle>Por división</PanelTitle>
              {divisions.length === 0 ? (
                <p className="mt-1 text-muted">
                  Este evento no tiene divisiones. Con ellas puedes comparar cursos, áreas o niveles.
                </p>
              ) : (
                <Table
                  bare
                  caption="Resultados por división"
                  className="mt-2"
                  head={
                    <>
                      <Th>División</Th>
                      <Th className="text-right max-sm:hidden">{byTeams ? 'Equipos' : 'Personas'}</Th>
                      <Th className="text-right">Puntos de media</Th>
                      <Th className="text-right">Retos de media</Th>
                    </>
                  }
                >
                  {divisions.map((division) => (
                    <tr key={division.name}>
                      <th scope="row" className="min-w-28 font-semibold wrap-anywhere">
                        {division.name}
                      </th>
                      <td className="text-right max-sm:hidden">{formatNumber(division.teams)}</td>
                      <td className="text-right">{formatNumber(division.averagePoints)}</td>
                      <td className="text-right">{String(division.averageSolves).replace('.', ',')}</td>
                    </tr>
                  ))}
                </Table>
              )}
            </Panel>
          </div>
          <Table
            caption="Resultados de cada reto"
            className="sm:min-w-[820px]"
            head={
              <>
                <Th>Reto</Th>
                <Th>Lo resolvieron</Th>
                <Th className="text-right max-sm:hidden">Lo intentaron</Th>
                <Th className="text-right max-sm:hidden">Respuestas</Th>
                <Th className="text-right max-sm:hidden">Hasta el primer acierto</Th>
              </>
            }
          >
            {[...challenges]
              .sort((a, b) => a.solves - b.solves)
              .map((challenge) => (
                <tr key={challenge.id}>
                  <th scope="row" className="font-semibold wrap-anywhere">
                    {challenge.name}
                    <span className="block font-normal text-muted text-note">{challenge.category}</span>
                  </th>
                  <td>
                    <SolvedBar solves={challenge.solves} total={teams} individual={!byTeams} />
                  </td>
                  <td className="text-right max-sm:hidden">{formatNumber(challenge.tried)}</td>
                  <td className="text-right max-sm:hidden">{formatNumber(challenge.attempts)}</td>
                  <td className="text-right max-sm:hidden">
                    {challenge.firstSolveMinutes === null
                      ? 'Sin aciertos'
                      : formatDuration(Math.max(1, challenge.firstSolveMinutes) * 60_000)}
                  </td>
                </tr>
              ))}
          </Table>
          <p className="text-muted text-note">
            Los retos van del menos al más resuelto. Las descargas se abren con cualquier hoja de cálculo.
          </p>
        </div>
      )}
    </>
  );
}

const DownloadLink = ({ href, children }: { href: string; children: ReactNode }) => (
  <ButtonAnchor href={href} download>
    <Download aria-hidden className="size-4.5" />
    {children}
  </ButtonAnchor>
);
