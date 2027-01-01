import {
  type AdminChallengeRow,
  type Page,
  plural,
  type SubmissionRow,
  type TeamCard,
} from '@innovaverso/contracts';
import type { Metadata } from 'next';
import { AdminHeading } from '@/components/admin/admin-heading';
import { AutoSelect } from '@/components/admin/auto-select';
import { SubmissionReview } from '@/components/admin/submission-review';
import { ButtonLink } from '@/components/ui/button';
import { Empty } from '@/components/ui/notice';
import { Pager } from '@/components/ui/pager';
import { SearchForm } from '@/components/ui/search-form';
import { first, type PageParams, toQuery } from '@/lib/search-params';
import { fetchApi, fetchOrNotFound, requireMember } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Envíos' };

const results = {
  correctas: 'correct',
  parciales: 'partial',
  incorrectas: 'incorrect',
  anuladas: 'annulled',
} as const;

export default async function SubmissionsPage(props: {
  params: Promise<{ slug: string }>;
  searchParams: PageParams<'buscar' | 'resultado' | 'reto' | 'equipo' | 'pagina'>;
}) {
  const { slug, event } = await requireMember((await props.params).slug, 'author');
  const { buscar, resultado, reto, equipo, pagina } = await props.searchParams;
  const filters = {
    buscar: first(buscar),
    resultado: first(resultado),
    reto: first(reto),
    equipo: first(equipo),
  };
  const [{ items, total, page, pageSize }, challenges, teams] = await Promise.all([
    fetchOrNotFound<Page<SubmissionRow>>(
      `/o/${slug}/admin/submissions${toQuery({
        search: filters.buscar,
        result: results[filters.resultado as keyof typeof results],
        challengeId: filters.reto,
        teamId: filters.equipo,
        page: first(pagina),
      })}`,
    ),
    fetchApi<AdminChallengeRow[]>(`/o/${slug}/admin/challenges`),
    fetchApi<TeamCard[]>(`/o/${slug}/teams`),
  ]);
  const filtered = Object.values(filters).some(Boolean);
  return (
    <>
      <AdminHeading
        title="Envíos"
        intro="Todas las respuestas que se enviaron, de la más nueva a la más antigua."
      />
      <SearchForm
        action="/admin/envios"
        placeholder="Equipo, persona, reto o respuesta"
        value={filters.buscar}
        status={plural(total, 'envío', 'envíos')}
      >
        <AutoSelect
          label="Resultado"
          name="resultado"
          value={filters.resultado}
          options={[
            ['', 'Todos'],
            ['correctas', 'Correctas'],
            ['parciales', 'Correctas, faltan otras'],
            ['incorrectas', 'Incorrectas'],
            ['anuladas', 'Anuladas'],
          ]}
        />
        <AutoSelect
          label="Reto"
          name="reto"
          value={filters.reto}
          options={[['', 'Todos'], ...challenges.map(({ id, name }): [string, string] => [id, name])]}
        />
        <AutoSelect
          label={event.mode === 'teams' ? 'Equipo' : 'Participante'}
          name="equipo"
          value={filters.equipo}
          options={[
            ['', 'Todos'],
            ...teams
              .map(({ id, name }): [string, string] => [id, name])
              .sort(([, a], [, b]) => a.localeCompare(b, 'es')),
          ]}
        />
      </SearchForm>
      {items.length === 0 ? (
        <Empty
          action={
            filtered && (
              <ButtonLink href="/admin/envios" look="primary">
                Quitar filtros
              </ButtonLink>
            )
          }
        >
          {filtered ? 'Ningún envío coincide con esos filtros.' : 'Todavía nadie envió una respuesta.'}
        </Empty>
      ) : (
        <SubmissionReview rows={items} />
      )}
      <Pager
        page={page}
        pageSize={pageSize}
        total={total}
        href={(next) => `/admin/envios${toQuery({ ...filters, pagina: next })}`}
      />
    </>
  );
}
