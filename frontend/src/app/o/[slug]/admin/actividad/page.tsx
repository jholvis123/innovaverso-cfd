import { type ActivityRow, type Page, plural } from '@innovaverso/contracts';
import type { Metadata } from 'next';
import { AdminHeading } from '@/components/admin/admin-heading';
import { ActivityList } from '@/components/admin/overview-view';
import { ButtonLink } from '@/components/ui/button';
import { Empty } from '@/components/ui/notice';
import { Pager } from '@/components/ui/pager';
import { Panel } from '@/components/ui/panel';
import { SearchForm } from '@/components/ui/search-form';
import { first, type PageParams, toQuery } from '@/lib/search-params';
import { fetchOrNotFound, requireMember } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Actividad' };

export default async function ActivityPage(props: {
  params: Promise<{ slug: string }>;
  searchParams: PageParams<'buscar' | 'pagina'>;
}) {
  const { slug } = await requireMember((await props.params).slug, 'admin');
  const { buscar, pagina } = await props.searchParams;
  const search = first(buscar);
  const { items, total, page, pageSize } = await fetchOrNotFound<Page<ActivityRow>>(
    `/o/${slug}/admin/activity${toQuery({ search, page: first(pagina) })}`,
  );
  return (
    <>
      <AdminHeading title="Actividad" intro="Quién cambió qué y cuándo. Este registro no se puede editar." />
      <SearchForm
        action="/admin/actividad"
        placeholder="Persona o cambio"
        value={search}
        status={plural(total, 'cambio', 'cambios')}
      />
      {items.length === 0 ? (
        <Empty
          action={
            search && (
              <ButtonLink href="/admin/actividad" look="primary">
                Ver todo
              </ButtonLink>
            )
          }
        >
          {search ? 'Ningún cambio coincide con la búsqueda.' : 'Todavía no hay cambios.'}
        </Empty>
      ) : (
        <Panel className="py-3 sm:py-4">
          <ActivityList rows={items} />
        </Panel>
      )}
      <Pager
        page={page}
        pageSize={pageSize}
        total={total}
        href={(next) => `/admin/actividad${toQuery({ buscar: search, pagina: next })}`}
      />
    </>
  );
}
