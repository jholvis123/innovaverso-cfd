import { formatNumber, type MatrixResult, plural, type SolveMatrix } from '@innovaverso/contracts';
import { Check, Download, X } from 'lucide-react';
import type { Metadata } from 'next';
import Form from 'next/form';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { AdminHeading } from '@/components/admin/admin-heading';
import { AutoSelect } from '@/components/admin/auto-select';
import { ButtonAnchor } from '@/components/ui/button';
import { Empty } from '@/components/ui/notice';
import { Table, Th } from '@/components/ui/table';
import { cn } from '@/lib/cn';
import { first, type PageParams, toQuery } from '@/lib/search-params';
import { fetchApi, requireMember } from '@/lib/server-api';

const title = 'Quién resolvió qué';
const address = '/admin/informe/quien-resolvio-que';
export const metadata: Metadata = { title };

export default async function MatrixPage(props: {
  params: Promise<{ slug: string }>;
  searchParams: PageParams<'division'>;
}) {
  const { slug, event } = await requireMember((await props.params).slug, 'author');
  const wanted = first((await props.searchParams).division);
  // Una división que ya no existe no deja la página vacía: se ven todas.
  const division = event.divisions.some(({ id }) => id === wanted) ? wanted : '';
  const path = `/o/${slug}/admin/report/matrix`;
  const { challenges, teams, total } = await fetchApi<SolveMatrix>(`${path}${toQuery({ division })}`);
  const byTeams = event.mode === 'teams';
  const hasClosed = teams.some((team) => team.results.includes('closed'));
  return (
    <>
      <AdminHeading
        back={{ href: '/admin/informe', label: 'Informe' }}
        title={title}
        intro={
          total > teams.length
            ? `${byTeams ? 'Los' : 'Las'} ${teams.length} ${byTeams ? 'primeros equipos' : 'primeras personas'} de ${formatNumber(total)}. La descarga trae ${byTeams ? 'todos' : 'todas'}.`
            : 'En el orden del marcador, con un reto en cada columna.'
        }
      >
        <ButtonAnchor href={`/api/v1${path}.csv`} download>
          <Download aria-hidden className="size-4.5" />
          Descargar la tabla
        </ButtonAnchor>
      </AdminHeading>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        {event.divisions.length > 0 && (
          <Form action={address}>
            <AutoSelect
              label="División"
              name="division"
              value={division}
              options={[
                ['', 'Todas'],
                ...event.divisions.map(({ id, name }): [string, string] => [id, name]),
              ]}
            />
          </Form>
        )}
        <ul aria-label="Qué significa cada marca" className="flex flex-wrap gap-x-5 gap-y-1 text-muted">
          {(hasClosed ? shown : shown.filter((result) => result !== 'closed')).map((result) => (
            <li key={result} className="flex items-center gap-2">
              <span aria-hidden className="grid size-5 place-items-center">
                {marks[result].icon}
              </span>
              {marks[result].label}
            </li>
          ))}
        </ul>
      </div>
      {challenges.length === 0 || teams.length === 0 ? (
        <Empty>
          {challenges.length === 0
            ? 'Todavía no hay retos publicados.'
            : 'Todavía no hay participantes con esos datos.'}
        </Empty>
      ) : (
        <Table
          caption={title}
          className="[&_:is(td,th)]:px-2"
          head={
            <>
              <Th className={cn(pinned, 'align-bottom')}>{byTeams ? 'Equipo' : 'Participante'}</Th>
              <Th className="pb-3 text-right align-bottom">Puntos</Th>
              {challenges.map((challenge) => (
                <th
                  key={challenge.id}
                  scope="col"
                  title={`${challenge.name}, ${challenge.category}`}
                  className="h-54 w-12 min-w-12 align-bottom font-semibold text-note"
                >
                  <Link
                    href={`/admin/retos/${challenge.id}`}
                    className="mx-auto block max-h-50 rotate-180 truncate py-1 decoration-field underline-offset-4 [writing-mode:vertical-rl] hover:underline"
                  >
                    {challenge.name}
                  </Link>
                </th>
              ))}
            </>
          }
        >
          {teams.map((team) => (
            <tr key={team.id}>
              <th scope="row" className={cn(pinned, 'font-semibold')}>
                <Link
                  href={`/equipos/${team.id}`}
                  className="line-clamp-2 decoration-field underline-offset-4 wrap-anywhere hover:underline"
                >
                  {team.name}
                </Link>
              </th>
              <td className="text-right">{formatNumber(team.points)}</td>
              {team.results.map((result, index) => (
                <td key={challenges[index]!.id} className="text-center">
                  <span className="mx-auto grid size-6 place-items-center">{marks[result].icon}</span>
                  <span className="sr-only">{marks[result].label}</span>
                </td>
              ))}
            </tr>
          ))}
        </Table>
      )}
      <p className="mt-4 text-muted text-note">
        {plural(challenges.length, 'reto publicado', 'retos publicados')}. En la descarga, cada casilla lleva
        los puntos que dio el reto.
      </p>
    </>
  );
}

/** La primera columna se queda a la vista al desplazar la tabla. */
const pinned =
  'sticky left-0 z-1 w-44 min-w-36 max-w-44 border-r bg-card pl-4! sm:w-60 sm:min-w-52 sm:max-w-60';

const shown: MatrixResult[] = ['solved', 'tried', 'none', 'closed'];
const marks: Record<MatrixResult, { label: string; icon: ReactNode }> = {
  solved: { label: 'Resuelto', icon: <Check aria-hidden strokeWidth={3.4} className="size-5 text-good" /> },
  tried: {
    label: 'Respondió sin acertar',
    icon: <X aria-hidden strokeWidth={2.4} className="size-4.5 text-muted" />,
  },
  none: {
    label: 'No respondió',
    icon: <span aria-hidden className="size-1.5 rounded-full bg-field" />,
  },
  closed: {
    label: 'No es para su división',
    icon: <span aria-hidden className="h-0.5 w-3.5 rounded-full bg-field" />,
  },
};
