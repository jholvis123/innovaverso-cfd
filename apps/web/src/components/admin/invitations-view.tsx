'use client';

import {
  type AdminInvitation,
  formatNumber,
  formErrors,
  type InvitationInput,
  invitationSchema,
  roleDescriptions,
  roleLabels,
  type SecretLink,
} from '@innovaverso/contracts';
import { type FormEvent, useState } from 'react';
import { useOrg, useOrgPath } from '@/components/org-context';
import { Button } from '@/components/ui/button';
import { ConfirmButton } from '@/components/ui/dialog';
import { Choices, Field, Input } from '@/components/ui/field';
import { Empty, Notice } from '@/components/ui/notice';
import { Panel, PanelTitle } from '@/components/ui/panel';
import { Table, Th } from '@/components/ui/table';
import { useToast } from '@/components/ui/toast';
import { api } from '@/lib/api';
import { formatCode } from '@/lib/format';
import { toNumber } from '@/lib/number';
import { formatShort } from '@/lib/time';
import { useSubmit } from '@/lib/use-submit';
import { CopyInvite } from './copy-invite';
import { SecretLinkBox } from './secret-link-box';

type InvitedRole = InvitationInput['role'];

export function InvitationsView(props: { initial: AdminInvitation[]; joinCode: string }) {
  const { event, timeZone } = useOrg();
  const path = useOrgPath();
  const toast = useToast();
  const [invitations, setInvitations] = useState(props.initial);
  const url = `${path}/admin/invitations`;
  const reload = async () => setInvitations(await api.get<AdminInvitation[]>(url));
  return (
    <div className="grid items-start gap-5 xl:grid-cols-[1fr_1.25fr]">
      <div className="flex min-w-0 flex-col gap-5">
        {event.registration === 'code' && (
          <Panel>
            <PanelTitle>Para los participantes ya tienes un código</PanelTitle>
            <p className="mt-1.5 text-muted">
              Se inscriben solos con{' '}
              <code className="font-mono text-ink tracking-wider">{formatCode(props.joinCode)}</code>. Usa una
              invitación solo si quieres limitar cuántas personas entran.
            </p>
            <div className="mt-3.5">
              <CopyInvite code={formatCode(props.joinCode)} />
            </div>
          </Panel>
        )}
        <NewInvitation url={url} onCreated={reload} />
      </div>
      <div className="min-w-0">
        <PanelTitle className="mb-3">Enlaces que siguen valiendo</PanelTitle>
        {invitations.length === 0 ? (
          <Empty>No hay ninguno. Los que se usan por completo o vencen desaparecen de esta lista.</Empty>
        ) : (
          <Table
            caption="Invitaciones que siguen valiendo"
            className="sm:min-w-[540px]"
            head={
              <>
                <Th>Invitación</Th>
                <Th className="text-right max-sm:hidden">Usos</Th>
                <Th className="max-sm:hidden">Vence</Th>
                <Th>
                  <span className="sr-only">Acciones</span>
                </Th>
              </>
            }
          >
            {invitations.map((invitation) => (
              <tr key={invitation.id}>
                <th scope="row" className="font-normal">
                  <span className="font-bold">{roleLabels[invitation.role]}</span>
                  {invitation.note && (
                    <span className="block text-muted text-note wrap-anywhere">{invitation.note}</span>
                  )}
                  <span className="block text-note sm:hidden">
                    {formatNumber(invitation.uses)} de {formatNumber(invitation.maxUses)} usos, vence el{' '}
                    {formatShort(invitation.expiresAt, timeZone)}
                  </span>
                </th>
                <td className="whitespace-nowrap text-right max-sm:hidden">
                  {formatNumber(invitation.uses)} de {formatNumber(invitation.maxUses)}
                </td>
                <td className="whitespace-nowrap max-sm:hidden">
                  {formatShort(invitation.expiresAt, timeZone)}
                </td>
                <td className="text-right">
                  <ConfirmButton
                    title="¿Anular esta invitación?"
                    description="El enlace deja de servir. Quienes ya entraron con él no pierden su cuenta."
                    confirm="Anular"
                    onConfirm={async () => {
                      await api.delete(`${url}/${invitation.id}`);
                      toast('Invitación anulada');
                      await reload();
                    }}
                  >
                    Anular
                  </ConfirmButton>
                </td>
              </tr>
            ))}
          </Table>
        )}
      </div>
    </div>
  );
}

function NewInvitation({ url, onCreated }: { url: string; onCreated: () => Promise<void> }) {
  const { viewer } = useOrg();
  const [role, setRole] = useState<InvitedRole>('player');
  const [note, setNote] = useState('');
  const [maxUses, setMaxUses] = useState('30');
  const [days, setDays] = useState('7');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [link, setLink] = useState<{ link: SecretLink; role: InvitedRole } | null>(null);
  const create = useSubmit(async (input: InvitationInput) => {
    setLink({ link: await api.post<SecretLink>(url, input), role: input.role });
    setNote('');
    await onCreated();
  });
  const submit = (submitted: FormEvent) => {
    submitted.preventDefault();
    const input: InvitationInput = {
      role,
      note,
      // Un enlace que da permisos sirve para una sola persona.
      maxUses: role === 'player' ? toNumber(maxUses) : 1,
      days: toNumber(days),
    };
    const found = formErrors(invitationSchema, input);
    setErrors(found);
    if (Object.keys(found).length === 0) create.run(input);
  };
  const roles = (['player', 'author', 'admin'] as const).filter(
    (option) => option !== 'admin' || viewer?.role === 'owner',
  );
  return (
    <Panel>
      <PanelTitle>Crear un enlace</PanelTitle>
      <form onSubmit={submit} noValidate className="mt-4 flex flex-col gap-5">
        <Choices
          legend="Quien lo use será"
          stacked
          value={role}
          onChange={setRole}
          options={roles.map((value) => ({
            value,
            label: roleLabels[value],
            detail: roleDescriptions[value],
          }))}
        />
        <div className="grid gap-x-4 gap-y-5 sm:grid-cols-2">
          {role === 'player' && (
            <Field label="Cuántas personas" error={errors.maxUses}>
              <Input
                type="number"
                inputMode="numeric"
                min={1}
                value={maxUses}
                onChange={(input) => setMaxUses(input.target.value)}
              />
            </Field>
          )}
          <Field label="Días que vale" error={errors.days}>
            <Input
              type="number"
              inputMode="numeric"
              min={1}
              value={days}
              onChange={(input) => setDays(input.target.value)}
            />
          </Field>
        </div>
        {role !== 'player' && (
          <p className="-mt-2 text-muted text-note">
            Sirve para una sola persona. Envíalo solo a quien corresponda: quien lo abra recibe esos permisos.
          </p>
        )}
        <Field
          label="Nota (opcional)"
          hint="Solo la ves tú, para saber a quién se lo diste."
          error={errors.note}
        >
          <Input
            value={note}
            onChange={(input) => setNote(input.target.value)}
            placeholder={role === 'player' ? '4.º B' : 'Profe de Informática'}
          />
        </Field>
        {create.error && <Notice tone="bad">{create.error.message}</Notice>}
        <Button type="submit" look="primary" className="self-start" pending={create.pending}>
          Crear enlace
        </Button>
        {link && (
          <SecretLinkBox link={link.link}>Enlace para {roleLabels[link.role].toLowerCase()}</SecretLinkBox>
        )}
      </form>
    </Panel>
  );
}
