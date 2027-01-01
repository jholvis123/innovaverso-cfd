'use client';

import { type AdminTeam, awardSchema, formatNumber, formErrors } from '@innovaverso/contracts';
import { type FormEvent, useState } from 'react';
import { useOrg, useOrgPath } from '@/components/org-context';
import { Button } from '@/components/ui/button';
import { ConfirmButton } from '@/components/ui/dialog';
import { Field, Input } from '@/components/ui/field';
import { Panel, PanelTitle } from '@/components/ui/panel';
import { useToast } from '@/components/ui/toast';
import { api } from '@/lib/api';
import { toNumber } from '@/lib/number';
import { formatShort } from '@/lib/time';
import { useSubmit } from '@/lib/use-submit';
import { FormError } from './form-error';

const signed = (points: number) => `${points > 0 ? '+' : '−'}${formatNumber(Math.abs(points))}`;

/** Puntos que da o quita la organización, con su motivo. */
export function TeamAwards({ team, onChanged }: { team: AdminTeam; onChanged: () => void }) {
  const { timeZone } = useOrg();
  const path = useOrgPath();
  const toast = useToast();
  const [points, setPoints] = useState('');
  const [reason, setReason] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const url = `${path}/admin/teams/${team.id}/awards`;
  const give = useSubmit(async (input: { points: number; reason: string }) => {
    await api.post(url, input);
    setPoints('');
    setReason('');
    toast(input.points > 0 ? 'Puntos añadidos' : 'Puntos quitados');
    onChanged();
  });
  const submit = (submitted: FormEvent) => {
    submitted.preventDefault();
    const input = { points: toNumber(points), reason };
    const found = formErrors(awardSchema, input);
    setErrors(found);
    if (Object.keys(found).length === 0) give.run(input);
  };
  return (
    <Panel>
      <PanelTitle>Puntos fuera de los retos</PanelTitle>
      {team.awards.length > 0 && (
        <ul className="mt-3.5 rounded-xl border border-line">
          {team.awards.map((award) => (
            <li
              key={award.id}
              className="flex items-center gap-3 border-line border-b py-1 pr-2 pl-4 last:border-b-0"
            >
              <strong className="tnum min-w-14 font-bold">{signed(award.points)}</strong>
              <span className="min-w-0 flex-1 wrap-anywhere">
                {award.reason}{' '}
                <time dateTime={award.at} className="text-muted text-note">
                  {formatShort(award.at, timeZone)}
                </time>
              </span>
              <ConfirmButton
                look="link"
                className="px-2"
                title="¿Anular esos puntos?"
                description={`Se anulan ${signed(award.points)} puntos por «${award.reason}».`}
                confirm="Anular"
                onConfirm={async () => {
                  await api.delete(`${url}/${award.id}`);
                  toast('Puntos anulados');
                  onChanged();
                }}
              >
                Anular
              </ConfirmButton>
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={submit} noValidate className="mt-3.5 flex flex-col gap-3">
        <div className="flex flex-wrap items-start gap-3">
          <Field label="Puntos" small className="w-28" error={errors.points}>
            <Input
              type="number"
              inputMode="numeric"
              step={10}
              placeholder="50"
              value={points}
              onChange={(input) => setPoints(input.target.value)}
            />
          </Field>
          <Field label="Motivo" small className="flex-1 basis-55" error={errors.reason}>
            <Input
              placeholder="Mejor explicación en clase"
              value={reason}
              onChange={(input) => setReason(input.target.value)}
            />
          </Field>
          <Button type="submit" className="mt-6.25" pending={give.pending}>
            Añadir
          </Button>
        </div>
        <p className="text-muted text-note">Con un número negativo se quitan puntos.</p>
        <FormError error={give.error} />
      </form>
    </Panel>
  );
}
