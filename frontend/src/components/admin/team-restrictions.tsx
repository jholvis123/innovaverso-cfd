'use client';

import type { AdminTeam } from '@innovaverso/contracts';
import type { ReactNode } from 'react';
import { useOrg, useOrgPath } from '@/components/org-context';
import { Button } from '@/components/ui/button';
import { ConfirmButton } from '@/components/ui/dialog';
import { Panel, PanelTitle } from '@/components/ui/panel';
import { useToast } from '@/components/ui/toast';
import { api } from '@/lib/api';
import { useSubmit } from '@/lib/use-submit';
import { FormError } from './form-error';

/** Quitar del marcador y sancionar: se aplican al confirmar. */
export function TeamRestrictions(props: { team: AdminTeam; onChanged: () => void; children?: ReactNode }) {
  const { team, onChanged, children } = props;
  const { event } = useOrg();
  const path = useOrgPath();
  const toast = useToast();
  const change = async (changes: { hidden: boolean } | { banned: boolean }, done: string) => {
    await api.patch(`${path}/admin/teams/${team.id}`, changes);
    toast(done);
    onChanged();
  };
  const show = useSubmit(() => change({ hidden: false }, 'Ya aparece en el marcador'));
  const forgive = useSubmit(() => change({ banned: false }, 'Sanción quitada'));
  const byTeams = event.mode === 'teams';
  return (
    <Panel>
      <PanelTitle>Marcador y sanciones</PanelTitle>
      <p className="mt-1.5 text-muted">
        {team.banned
          ? 'Tiene una sanción: no puede enviar respuestas ni aparece en el marcador.'
          : team.hidden
            ? 'Puede jugar, pero no aparece en el marcador.'
            : 'Aparece en el marcador y cuenta para los puestos.'}
      </p>
      <div className="mt-3.5 flex flex-wrap gap-2.5">
        {team.hidden ? (
          <Button size="sm" onClick={show.run} pending={show.pending}>
            Volver a mostrar en el marcador
          </Button>
        ) : (
          <ConfirmButton
            danger={false}
            title={byTeams ? '¿Ocultar el equipo?' : '¿Ocultar a la persona?'}
            description="Puede seguir jugando, pero no aparece en el marcador ni cuenta para los puestos. Sirve para pruebas o invitados."
            confirm="Ocultar"
            onConfirm={() => change({ hidden: true }, 'Ya no aparece en el marcador')}
          >
            Ocultar del marcador
          </ConfirmButton>
        )}
        {team.banned ? (
          <Button size="sm" onClick={forgive.run} pending={forgive.pending}>
            Quitar la sanción
          </Button>
        ) : (
          <ConfirmButton
            look="danger"
            title={byTeams ? '¿Sancionar al equipo?' : '¿Sancionar a la persona?'}
            description="Deja de poder enviar respuestas y sale del marcador. Sus puntos se guardan: vuelven si quitas la sanción."
            confirm="Sancionar"
            onConfirm={() => change({ banned: true }, 'Sanción aplicada')}
          >
            Sancionar
          </ConfirmButton>
        )}
        {children}
      </div>
      <div className="mt-3 empty:hidden">
        <FormError error={show.error ?? forgive.error} />
      </div>
    </Panel>
  );
}
