'use client';

import { type FieldValues, type InvitationInfo, isStaff, type JoinInput } from '@innovaverso/contracts';
import { type FormEvent, useEffect, useState } from 'react';
import { FieldInputs } from '@/components/fields/field-inputs';
import { useOrg } from '@/components/org-context';
import { Button } from '@/components/ui/button';
import { Choices, Field, Input } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { PasswordInput } from '@/components/ui/password-input';
import { api } from '@/lib/api';
import { useLinkHash } from '@/lib/use-link-hash';
import { useSubmit } from '@/lib/use-submit';

/** Inscripción en el evento: con código, abierta o con una invitación. */
export function JoinForm({
  invitation,
  onJoined,
}: {
  invitation?: { token: string; info: InvitationInfo };
  onJoined?: () => void;
}) {
  const { slug, event, viewer, ...org } = useOrg();
  const joinsAsStaff = isStaff(invitation?.info.role);
  const needsCode = event.registration === 'code' && !invitation;
  // Con dominios de correo, el usuario no basta: no dice de dónde es la persona.
  const domains = invitation ? [] : event.emailDomains;
  const canChooseUsername = needsCode && domains.length === 0;
  const [useEmail, setUseEmail] = useState(false);
  const withUsername = canChooseUsername && !useEmail;
  // A quien organiza no se le piden los datos de los participantes.
  const extra = joinsAsStaff ? [] : org.fields.person;
  const competesAlone = event.mode === 'individual' && !joinsAsStaff;

  const [values, setValues] = useState({
    code: '',
    displayName: viewer?.name ?? '',
    login: '',
    password: '',
    divisionId: '',
  });
  const [details, setDetails] = useState<FieldValues>({});
  const change = (name: keyof typeof values) => (event: { target: { value: string } }) =>
    setValues((current) => ({ ...current, [name]: event.target.value }));

  // El código puede venir en el enlace que reparte la organización: /registro#ABCD-1234
  const linkCode = useLinkHash();
  useEffect(() => {
    if (linkCode) setValues((current) => ({ ...current, code: linkCode }));
  }, [linkCode]);

  const join = useSubmit(() => {
    const input: JoinInput = {
      displayName: values.displayName,
      ...(needsCode && { code: values.code }),
      ...(invitation && { invitation: invitation.token }),
      ...(competesAlone && values.divisionId && { divisionId: values.divisionId }),
      ...(extra.length > 0 && { details }),
      ...(!viewer && {
        password: values.password,
        [withUsername ? 'username' : 'email']: values.login,
      }),
    };
    return api.post(`/o/${slug}/join`, input);
  });
  const submit = async (submitEvent: FormEvent) => {
    submitEvent.preventDefault();
    if (!(await join.run())) return;
    onJoined?.();
    window.location.assign(joinsAsStaff ? '/admin' : event.mode === 'teams' ? '/equipo' : '/retos');
  };
  const { fields = {} } = join.error ?? {};
  const known = [
    ...['code', 'displayName', 'username', 'email', 'password', 'divisionId'],
    ...extra.map(({ id }) => `details.${id}`),
  ];
  const general = join.error && !Object.keys(fields).some((name) => known.includes(name));

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-5">
      {general && <Notice tone="bad">{join.error!.message}</Notice>}
      {needsCode && (
        <Field label="Código de acceso" hint="Te lo da la organización." error={fields.code}>
          <Input
            value={values.code}
            onChange={change('code')}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            className="font-mono text-lg uppercase"
          />
        </Field>
      )}
      <Field
        label="Tu nombre"
        hint={joinsAsStaff ? undefined : 'Lo verán los demás participantes. Puede ser un apodo.'}
        error={fields.displayName}
      >
        <Input value={values.displayName} onChange={change('displayName')} autoComplete="nickname" />
      </Field>
      {competesAlone && event.divisions.length > 0 && (
        <Choices
          legend="Tu división"
          value={values.divisionId}
          options={event.divisions.map(({ id, name }) => ({ value: id, label: name }))}
          onChange={(divisionId) => setValues((current) => ({ ...current, divisionId }))}
          error={fields.divisionId}
        />
      )}
      <FieldInputs fields={extra} values={details} onChange={setDetails} errors={fields} />
      {!viewer && (
        <>
          <div>
            {withUsername ? (
              <Field
                label="Usuario"
                hint="Con él vuelves a entrar. No pedimos tu correo."
                error={fields.username}
              >
                <Input
                  value={values.login}
                  onChange={change('login')}
                  autoComplete="username"
                  autoCapitalize="none"
                  spellCheck={false}
                />
              </Field>
            ) : (
              <Field
                label="Correo"
                hint={domains.length > 0 && `Tiene que ser de ${listText(domains)}.`}
                error={fields.email}
              >
                <Input
                  type="email"
                  value={values.login}
                  onChange={change('login')}
                  autoComplete="username"
                  spellCheck={false}
                />
              </Field>
            )}
            {canChooseUsername && (
              <Button
                look="link"
                size="sm"
                onClick={() => {
                  setUseEmail(!useEmail);
                  setValues((current) => ({ ...current, login: '' }));
                  join.clear();
                }}
              >
                {useEmail ? 'Entrar con un usuario, sin correo' : 'Prefiero usar mi correo'}
              </Button>
            )}
          </div>
          <Field
            label="Contraseña"
            hint={`Al menos ${joinsAsStaff ? 10 : 8} caracteres.`}
            error={fields.password}
          >
            <PasswordInput
              value={values.password}
              onChange={change('password')}
              autoComplete="new-password"
            />
          </Field>
        </>
      )}
      <Button type="submit" look="primary" pending={join.pending}>
        {joinsAsStaff ? 'Aceptar la invitación' : 'Inscribirme'}
      </Button>
    </form>
  );
}

/** «a.com, b.com o c.com». Un comodín se explica con palabras. */
const listText = (domains: string[]) =>
  new Intl.ListFormat('es', { type: 'disjunction' }).format(
    domains.map((domain) => domain.replace(/^\*\./, 'cualquier dirección que termine en .')),
  );
