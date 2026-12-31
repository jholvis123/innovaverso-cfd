import type { PersonCard } from '@innovaverso/contracts';
import type { Metadata } from 'next';
import { PageHeading } from '@/components/site/page-heading';
import { PeopleList } from '@/components/teams/people-list';
import { fetchApi, requireMember } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Usuarios' };

export default async function PeoplePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug, event } = await requireMember((await params).slug);
  return (
    <>
      <PageHeading above={event.name} title="Usuarios" />
      <div className="wrap">
        <PeopleList people={await fetchApi<PersonCard[]>(`/o/${slug}/people`)} />
      </div>
    </>
  );
}
