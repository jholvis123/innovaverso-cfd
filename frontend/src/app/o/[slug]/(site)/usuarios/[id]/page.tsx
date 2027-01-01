import { formatNumber, type PersonProfile } from '@innovaverso/contracts';
import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { PageHeading } from '@/components/site/page-heading';
import { FactsPanel, SolvesPanel } from '@/components/teams/team-profile';
import { Figures } from '@/components/ui/panel';
import { cn } from '@/lib/cn';
import { fetchOrNotFound, requireMember } from '@/lib/server-api';

type Props = { params: Promise<{ slug: string; id: string }> };

const loadPerson = ({ slug, id }: { slug: string; id: string }) =>
  fetchOrNotFound<PersonProfile>(`/o/${slug}/people/${encodeURIComponent(id)}`);

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug, id } = await params;
  await requireMember(slug);
  return { title: (await loadPerson({ slug, id })).name };
}

/** Lo que una persona aportó a su equipo. Quien participa por su cuenta ya tiene la página de su puesto. */
export default async function PersonPage({ params }: Props) {
  const { slug, id } = await params;
  const { event } = await requireMember(slug);
  const person = await loadPerson({ slug, id });
  const { team, facts, solves, otherSolves, points } = person;
  if (event.mode === 'individual' && team) redirect(`/equipos/${team.id}`);
  return (
    <>
      <PageHeading
        above={
          team ? (
            <Link href={`/equipos/${team.id}`} className="underline underline-offset-4 hover:text-ink">
              {team.name}
            </Link>
          ) : (
            'Sin equipo'
          )
        }
        title={person.name}
      >
        <Figures
          items={[
            { label: 'Puntos que aportó', value: formatNumber(points) },
            { label: 'Resueltos', value: formatNumber(solves.length + otherSolves) },
          ]}
          className="grid-cols-2 max-sm:w-full"
        />
      </PageHeading>
      <div className={cn('wrap grid items-start gap-6', facts.length > 0 && 'lg:grid-cols-[1fr_360px]')}>
        <SolvesPanel solves={solves} others={otherSolves} />
        <FactsPanel facts={facts} />
      </div>
    </>
  );
}
