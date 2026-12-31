'use client';

import {
  type AdminPerson,
  formErrors,
  personUpdateSchema,
  ROLES,
  type Role,
  roleDescriptions,
  roleLabels,
  type SecretLink,
} from '@innovaverso/contracts';
import { useRouter } from 'next/navigation';
import { type FormEvent, useState } from 'react';
import { useOrg, useOrgPath } from '@/components/org-context';
import { Button } from '@/components/ui/button';
import { ConfirmButton, Dialog } from '@/components/ui/dialog';
import { Field, Input, Select } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { useToast } from '@/components/ui/toast';
import { api } from '@/lib/api';
import { useSubmit } from '@/lib/use-submit';
import type { TeamOption } from './people-table';
import { SecretLinkBox } from './secret-link-box';

export function PersonDialog(props: { person: AdminPerson; teams: TeamOption[]; onClose: () => void }) {
  const { person, teams, onClose } = props;
  const { event, viewer } = useOrg();
  const path = useOrgPath();
  const router = useRouter();
  const toast = useToast();
  const [name, setName] = useState(person.name);
  const [role, setRole] = useState<Role>(person.role);
  const [teamId, setTeamId] = useState(person.team?.id ?? '');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const url = `${path}/admin/people/${person.id}`;
  const canMove = event.mode === 'teams' && person.enrolled && role === 'player';
  const changes = {
    ...(name.trim() !== person.name && { displayName: name }),
    ...(role !== person.role && { role }),
    ...(canMove && teamId !== (person.team?.id ?? '') && { teamId: teamId || null }),
  };
  const save = useSubmit(async () => {
    await api.patch(url, changes);
    toast('Cambios guardados');
    router.refresh();
    onClose();
  });
  const submit = (submitted: FormEvent) => {
    submitted.preventDefault();
    const found = formErrors(personUpdateSchema, changes);
    setErrors(found);
    if (Object.keys(found).length === 0) save.run();
  };
  const roles = ROLES.filter(
    (option) => viewer?.role === 'owner' || option === 'player' || option === 'author',
  );
  return (
    <Dialog open onClose={onClose} title={person.name} above={person.login}>
      <form onSubmit={submit} noValidate className="flex flex-col gap-5">
        <Field label="Nombre visible" error={errors.displayName}>
          <Input value={name} onChange={(input) => setName(input.target.value)} />
        </Field>
        {person.hasUsername ? (
          <p>
            <strong className="font-bold">Permisos: {roleLabels[person.role].toLowerCase()}.</strong>{' '}
            <span className="text-muted">
              Entra con un usuario, sin correo. Para dar permisos hace falta una cuenta con correo: créale una
              invitación.
            </span>
          </p>
        ) : (
          <Field label="Permisos" hint={roleDescriptions[role]}>
            <Select value={role} onChange={(input) => setRole(input.target.value as Role)}>
              {roles.map((option) => (
                <option key={option} value={option}>
                  {roleLabels[option]}
                </option>
              ))}
            </Select>
          </Field>
        )}
        {canMove && (
          <Field
            label="Equipo"
            hint="Los puntos que ya ganó se quedan en el equipo donde los ganó."
            error={save.error?.fields.teamId}
          >
            <Select value={teamId} onChange={(input) => setTeamId(input.target.value)}>
              <option value="">Sin equipo</option>
              {[...teams]
                .sort((a, b) => a.name.localeCompare(b.name, 'es'))
                .map((team) => (
                  <option key={team.id} value={team.id}>
                    {team.name}
                  </option>
                ))}
            </Select>
          </Field>
        )}
        {save.error && !save.error.fields.teamId && <Notice tone="bad">{save.error.message}</Notice>}
        <Button
          type="submit"
          look="primary"
          className="self-start"
          pending={save.pending}
          disabled={Object.keys(changes).length === 0}
        >
          Guardar cambios
        </Button>
      </form>
      <div className="mt-6 border-line border-t pt-5">
        <Access person={person} url={url} />
      </div>
    </Dialog>
  );
}

/** Contraseña y bloqueo: se aplican al momento. */
function Access({ person, url }: { person: AdminPerson; url: string }) {
  const router = useRouter();
  const toast = useToast();
  const [link, setLink] = useState<SecretLink | null>(null);
  const makeLink = useSubmit(async () => setLink(await api.post<SecretLink>(`${url}/password-link`)));
  const setBlocked = async (blocked: boolean) => {
    await api.patch(url, { blocked });
    toast(blocked ? `${person.name} ya no puede entrar` : `${person.name} puede entrar otra vez`);
    router.refresh();
  };
  const unblock = useSubmit(() => setBlocked(false));
  const error = makeLink.error ?? unblock.error;
  return (
    <>
      {link ? (
        <SecretLinkBox link={link}>Enlace para que {person.name} cree su contraseña</SecretLinkBox>
      ) : (
        <p className="text-muted">
          {person.hasUsername
            ? 'Si olvidó su contraseña, créale un enlace de un solo uso para que elija otra.'
            : 'Entra con su correo: solo esta persona puede cambiar su contraseña.'}
        </p>
      )}
      <div className="mt-4 flex flex-wrap gap-2.5">
        {person.hasUsername && !link && (
          <Button size="sm" onClick={makeLink.run} pending={makeLink.pending}>
            Crear enlace de contraseña
          </Button>
        )}
        {person.blocked ? (
          <Button size="sm" onClick={unblock.run} pending={unblock.pending}>
            Dejar entrar otra vez
          </Button>
        ) : (
          <ConfirmButton
            look="danger"
            title={`¿Bloquear a ${person.name}?`}
            description="No podrá entrar a la página hasta que quites el bloqueo. Los puntos que ganó no cambian."
            confirm="Bloquear"
            onConfirm={() => setBlocked(true)}
          >
            Bloquear
          </ConfirmButton>
        )}
      </div>
      {error && (
        <Notice tone="bad" className="mt-3">
          {error.message}
        </Notice>
      )}
    </>
  );
}
