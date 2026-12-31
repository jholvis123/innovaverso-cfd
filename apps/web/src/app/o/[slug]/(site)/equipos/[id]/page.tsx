import type { TeamDetail } from '@innovaverso/contracts';
import type { Metadata } from 'next';
import { PageHeading } from '@/components/site/page-heading';
import { TeamProfile } from '@/components/teams/team-profile';
import { divisionText, teamFigures } from '@/components/teams/team-summary';
import { Figures } from '@/components/ui/panel';
import { fetchOrNotFound, requireMember } from '@/lib/server-api';

type Props = { params: Promise<{ slug: string; id: string }> };

const loadTeam = ({ slug, id }: { slug: string; id: string }) =>
  fetchOrNotFound<TeamDetail>(`/o/${slug}/teams/${encodeURIComponent(id)}`);

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug, id } = await params;
  await requireMember(slug);
  return { title: (await loadTeam({ slug, id })).name };
}

export default async function TeamPage({ params }: Props) {
  const { slug, id } = await params;
  const { event } = await requireMember(slug);
  const team = await loadTeam({ slug, id });
  return (
    <>
      <PageHeading
        above={event.mode === 'teams' ? divisionText(team.division, team.members) : team.division?.name}
        title={team.name}
      >
        <Figures items={teamFigures(team)} className="max-sm:w-full" />
      </PageHeading>
      <TeamProfile team={team} />
    </>
  );
}
