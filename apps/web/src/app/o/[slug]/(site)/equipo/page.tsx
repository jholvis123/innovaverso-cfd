import { isStaff, type MyTeam } from '@innovaverso/contracts';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { FormPage } from '@/components/site/form-page';
import { PageHeading } from '@/components/site/page-heading';
import { JoinTeam } from '@/components/teams/join-team';
import { TeamInvite } from '@/components/teams/team-invite';
import { TeamProfile } from '@/components/teams/team-profile';
import { divisionText, teamFigures } from '@/components/teams/team-summary';
import { Figures } from '@/components/ui/panel';
import { fetchApi, requireMember } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Mi equipo' };

export default async function MyTeamPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug, event, viewer } = await requireMember((await params).slug);
  if (isStaff(viewer.role)) redirect('/equipos');
  if (!viewer.enrolled) redirect('/registro');
  if (!viewer.team)
    return event.phase === 'ended' ? (
      <FormPage title="Tu equipo">
        <p>{event.name} terminó y no llegaste a tener equipo.</p>
      </FormPage>
    ) : (
      <JoinTeam />
    );
  const team = await fetchApi<MyTeam>(`/o/${slug}/team`);
  const inTeams = event.mode === 'teams';
  return (
    <>
      <PageHeading
        above={inTeams ? divisionText(team.division, team.members) : 'Mis resultados'}
        title={team.name}
      >
        <Figures items={teamFigures(team)} className="max-sm:w-full" />
      </PageHeading>
      <TeamProfile team={team}>{inTeams && <TeamInvite team={team} />}</TeamProfile>
    </>
  );
}
