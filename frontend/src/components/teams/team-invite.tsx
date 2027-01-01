'use client';

import { type MyTeam, plural } from '@innovaverso/contracts';
import { useRouter } from 'next/navigation';
import { useOrg, useOrgPath } from '@/components/org-context';
import { CopyButton } from '@/components/ui/copy-button';
import { ConfirmButton } from '@/components/ui/dialog';
import { Panel, PanelTitle } from '@/components/ui/panel';
import { api } from '@/lib/api';
import { formatCode } from '@/lib/format';

/** Código para invitar a otras personas al equipo, y cómo salir de él. */
export function TeamInvite({ team }: { team: MyTeam }) {
  const { event } = useOrg();
  const path = useOrgPath();
  const router = useRouter();
  const free = event.maxTeamSize - team.members;
  const canLeave = event.phase !== 'ended' && event.teamCreation && !team.started;
  return (
    <Panel>
      <PanelTitle>Invita a tu equipo</PanelTitle>
      <p className="mt-2 text-muted">
        {free > 0
          ? `${free === 1 ? 'Queda' : 'Quedan'} ${plural(free, 'lugar', 'lugares')}. Comparte este código solo con tu equipo.`
          : 'El equipo está completo.'}
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-2.5">
        <code className="rounded-[10px] bg-soft px-4 py-2 font-mono text-xl tracking-wider">
          {formatCode(team.joinCode)}
        </code>
        <CopyButton text={formatCode(team.joinCode)} />
      </div>
      <div className="mt-3 flex flex-wrap gap-x-5">
        {team.isCaptain && (
          <ConfirmButton
            look="link"
            danger={false}
            title="¿Cambiar el código?"
            description="El código anterior dejará de servir. Nadie sale del equipo."
            confirm="Cambiar el código"
            onConfirm={async () => {
              await api.post(`${path}/team/code`);
              router.refresh();
            }}
          >
            Cambiar el código
          </ConfirmButton>
        )}
        {canLeave && (
          <ConfirmButton
            look="link"
            title="¿Salir del equipo?"
            description={
              team.isCaptain && team.members > 1
                ? 'Otra persona pasa a encabezarlo. Podrás unirte a otro o crear uno nuevo.'
                : team.members === 1
                  ? 'Eres la única persona: el equipo desaparece. Podrás unirte a otro o crear uno nuevo.'
                  : 'Podrás unirte a otro o crear uno nuevo.'
            }
            confirm="Salir del equipo"
            onConfirm={async () => {
              await api.post(`${path}/team/leave`);
              window.location.assign('/equipo');
            }}
          >
            Salir del equipo
          </ConfirmButton>
        )}
      </div>
    </Panel>
  );
}
