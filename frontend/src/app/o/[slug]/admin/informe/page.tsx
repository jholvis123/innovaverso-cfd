import { formatNumber, type Report } from '@innovaverso/contracts';
import { Download } from 'lucide-react';
import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { AdminHeading } from '@/components/admin/admin-heading';
import { SolvedBar } from '@/components/admin/challenge-table';
import { PointsChart } from '@/components/admin/points-chart';
import { ShareList } from '@/components/admin/share-list';
import { ButtonAnchor, ButtonLink } from '@/components/ui/button';
import { Empty } from '@/components/ui/notice';
import { type Figure, Figures, Panel, PanelTitle } from '@/components/ui/panel';
import { Table, Th } from '@/components/ui/table';
import { fetchApi, requireMember } from '@/lib/server-api';
import { formatDuration } from '@/lib/time';

export const metadata: Metadata = { title: 'Informe' };

export default async function ReportPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug, event } = await requireMember((await params).slug, 'author');
  const report = await fetchApi<Report>(`/o/${slug}/admin/report`);
  const byTeams = event.mode === 'teams';
  const { teams, points, challenges, categories, topics, divisions } = report;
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
        <ButtonLink href="/admin/informe/quien-resolvio-que">Quién resolvió qué</ButtonLink>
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
          <Figures items={figuresOf(report, byTeams)} />
          <div className="grid gap-5 lg:grid-cols-2">
            <PointsChart points={points} />
            <Panel>
              <PanelTitle>Qué dominan y qué les cuesta</PanelTitle>
              <p className="mt-1 text-muted">
                Aciertos logrados en cada categoría, sobre todos los que eran posibles.
              </p>
              <ShareList groups={categories} />
            </Panel>
            <Panel>
              <PanelTitle>Por tema</PanelTitle>
              {topics.length === 0 ? (
                <p className="mt-1 text-muted">
                  Los retos todavía no tienen temas. Se ponen al editar un reto, en «Etiquetas, temas y
                  autoría», y aquí dicen qué aprendieron y qué conviene repasar.
                </p>
              ) : (
                <>
                  <p className="mt-1 text-muted">Lo mismo, según lo que enseña cada reto.</p>
                  <ShareList groups={topics} />
                </>
              )}
            </Panel>
            <Panel className="self-start">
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
                      <th scope="row" className="min-w-36 font-semibold wrap-anywhere">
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
                <Th className="text-right max-sm:hidden">Fallos</Th>
                <Th className="text-right max-sm:hidden">Hasta el primer acierto</Th>
              </>
            }
          >
            {[...challenges]
              .sort((a, b) => shareOf(a) - shareOf(b))
              .map((challenge) => (
                <tr key={challenge.id}>
                  <th scope="row" className="font-semibold wrap-anywhere">
                    {challenge.name}
                    <span className="block font-normal text-muted text-note">{challenge.category}</span>
                  </th>
                  <td>
                    <SolvedBar solves={challenge.solves} total={challenge.audience} individual={!byTeams} />
                  </td>
                  <td className="text-right max-sm:hidden">{formatNumber(challenge.tried)}</td>
                  <td className="text-right max-sm:hidden">{formatNumber(challenge.attempts)}</td>
                  <td className="text-right max-sm:hidden">{formatNumber(challenge.wrong)}</td>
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

/** De quienes podían ver el reto, qué parte lo resolvió. */
const shareOf = ({ solves, audience }: Report['challenges'][number]) => solves / Math.max(1, audience);

function figuresOf({ teams, points, challenges }: Report, byTeams: boolean): Figure[] {
  const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);
  const scoring = points.filter((value) => value > 0).length;
  const sent = sum(challenges.map((challenge) => challenge.attempts));
  const wrong = sum(challenges.map((challenge) => challenge.wrong));
  const solved = challenges.filter((challenge) => challenge.solves > 0).length;
  return [
    {
      label: byTeams ? 'Equipos' : 'Participantes',
      value: formatNumber(teams),
      note: `${formatNumber(scoring)} con puntos`,
    },
    {
      label: 'Puntos de media',
      value: formatNumber(Math.round(sum(points) / teams)),
      note: `El puntaje más alto: ${formatNumber(points[0] ?? 0)}`,
    },
    {
      label: 'Retos resueltos',
      value: `${formatNumber(solved)} de ${formatNumber(challenges.length)}`,
      note: 'Por al menos uno',
    },
    {
      label: 'Respuestas',
      value: formatNumber(sent),
      note: sent > 0 && `${Math.round((100 * (sent - wrong)) / sent)} % correctas`,
    },
  ];
}

const DownloadLink = ({ href, children }: { href: string; children: ReactNode }) => (
  <ButtonAnchor href={href} download>
    <Download aria-hidden className="size-4.5" />
    {children}
  </ButtonAnchor>
);
