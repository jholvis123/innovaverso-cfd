import {
  type AdminPerson,
  type Page,
  PERSON_FILTERS,
  personFilterLabels,
  plural,
} from '@innovaverso/contracts';
import { Download } from 'lucide-react';
import type { Metadata } from 'next';
import { AdminHeading } from '@/components/admin/admin-heading';
import { AutoSelect } from '@/components/admin/auto-select';
import { PeopleTable } from '@/components/admin/people-table';
import { ButtonAnchor, ButtonLink } from '@/components/ui/button';
import { Empty } from '@/components/ui/notice';
import { Pager } from '@/components/ui/pager';
import { SearchForm } from '@/components/ui/search-form';
import { first, type PageParams, toQuery } from '@/lib/search-params';
import { fetchOrNotFound, requireMember } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Cuentas' };

export default async function PeoplePage(props: {
  params: Promise<{ slug: string }>;
  searchParams: PageParams<'buscar' | 'mostrar' | 'pagina'>;
}) {
  const { slug, event, fields } = await requireMember((await props.params).slug, 'admin');
  const { buscar, mostrar, pagina } = await props.searchParams;
  const filters = { buscar: first(buscar), mostrar: first(mostrar) };
  const { items, total, page, pageSize } = await fetchOrNotFound<Page<AdminPerson>>(
    `/o/${slug}/admin/people${toQuery({ search: filters.buscar, filter: filters.mostrar, page: first(pagina) })}`,
  );
  const byTeams = event.mode === 'teams';
  const asksMore = fields.person.some((field) => field.required);
  const options = PERSON_FILTERS.filter(
    (filter) => (filter !== 'noTeam' || byTeams) && (filter !== 'incomplete' || asksMore),
  );
  return (
    <>
      <AdminHeading title="Cuentas" intro="Todas las personas que entran a tu página, con sus permisos.">
        <ButtonAnchor href={`/api/v1/o/${slug}/admin/people.csv`} download>
          <Download aria-hidden className="size-4.5" />
          Descargar lista
        </ButtonAnchor>
        <ButtonLink href="/admin/invitaciones">Invitar</ButtonLink>
        <ButtonLink href="/admin/personas/nuevas" look="primary">
          Añadir personas
        </ButtonLink>
      </AdminHeading>
      <SearchForm
        action="/admin/personas"
        placeholder={byTeams ? 'Nombre, usuario, correo o equipo' : 'Nombre, usuario o correo'}
        value={filters.buscar}
        status={plural(total, 'persona', 'personas')}
      >
        <AutoSelect
          label="Mostrar"
          name="mostrar"
          value={filters.mostrar}
          options={options.map((filter) => [filter === 'all' ? '' : filter, personFilterLabels[filter]])}
        />
      </SearchForm>
      {items.length === 0 ? (
        <Empty
          action={
            <ButtonLink href="/admin/personas" look="primary">
              Ver todas
            </ButtonLink>
          }
        >
          {filters.buscar ? 'Nadie coincide con esa búsqueda.' : 'No hay nadie en esa situación.'}
        </Empty>
      ) : (
        <PeopleTable people={items} />
      )}
      <Pager
        page={page}
        pageSize={pageSize}
        total={total}
        href={(next) => `/admin/personas${toQuery({ ...filters, pagina: next })}`}
      />
    </>
  );
}
