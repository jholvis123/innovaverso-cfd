import { type AdminPerson, type AdminTeam, type Page, plural } from '@innovaverso/contracts';
import type { Metadata } from 'next';
import { AdminHeading } from '@/components/admin/admin-heading';
import { PeopleTable } from '@/components/admin/people-table';
import { ButtonLink } from '@/components/ui/button';
import { Empty } from '@/components/ui/notice';
import { Pager } from '@/components/ui/pager';
import { SearchForm } from '@/components/ui/search-form';
import { first, type PageParams, toQuery } from '@/lib/search-params';
import { fetchApi, fetchOrNotFound, requireMember } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Cuentas' };

export default async function PeoplePage(props: {
  params: Promise<{ slug: string }>;
  searchParams: PageParams<'buscar' | 'pagina'>;
}) {
  const { slug, event } = await requireMember((await props.params).slug, 'admin');
  const { buscar, pagina } = await props.searchParams;
  const search = first(buscar);
  const [{ items, total, page, pageSize }, teams] = await Promise.all([
    fetchOrNotFound<Page<AdminPerson>>(`/o/${slug}/admin/people${toQuery({ search, page: first(pagina) })}`),
    fetchApi<AdminTeam[]>(`/o/${slug}/admin/teams`),
  ]);
  return (
    <>
      <AdminHeading title="Cuentas" intro="Todas las personas que entran a tu página, con sus permisos.">
        <ButtonLink href="/admin/invitaciones" look="primary">
          Invitar
        </ButtonLink>
      </AdminHeading>
      <SearchForm
        action="/admin/personas"
        placeholder={event.mode === 'teams' ? 'Nombre, usuario, correo o equipo' : 'Nombre, usuario o correo'}
        value={search}
        status={plural(total, 'persona', 'personas')}
      />
      {items.length === 0 ? (
        <Empty
          action={
            <ButtonLink href="/admin/personas" look="primary">
              Ver todas
            </ButtonLink>
          }
        >
          Nadie coincide con esa búsqueda.
        </Empty>
      ) : (
        <PeopleTable people={items} teams={teams.map(({ id, name }) => ({ id, name }))} />
      )}
      <Pager
        page={page}
        pageSize={pageSize}
        total={total}
        href={(next) => `/admin/personas${toQuery({ buscar: search, pagina: next })}`}
      />
    </>
  );
}
