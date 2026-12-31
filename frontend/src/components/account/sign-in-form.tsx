'use client';

import { type FormEvent, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { PasswordInput } from '@/components/ui/password-input';
import { api } from '@/lib/api';
import { useSubmit } from '@/lib/use-submit';

/** Entrar con correo o, en la página de una organización, con el usuario de esa organización. */
export function SignInForm(props: { path: string; returnTo: string; identifierLabel: string }) {
  const { path, returnTo, identifierLabel } = props;
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const signIn = useSubmit(() => api.post(path, { identifier, password }));

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    // Recarga completa: toda la página cambia según quién entra. Lo que va detrás de `#`, como el código
    // de un equipo, no llega al servidor: solo se puede conservar aquí.
    if (await signIn.run()) window.location.assign(returnTo + window.location.hash);
  };
  const { fields = {} } = signIn.error ?? {};
  const hasFields = Object.keys(fields).length > 0;

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-5">
      {signIn.error && !hasFields && <Notice tone="bad">{signIn.error.message}</Notice>}
      <Field label={identifierLabel} error={fields.identifier}>
        <Input
          name="username"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          value={identifier}
          onChange={(event) => setIdentifier(event.target.value)}
        />
      </Field>
      <Field label="Contraseña" error={fields.password}>
        <PasswordInput
          name="password"
          autoComplete="current-password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />
      </Field>
      <Button type="submit" look="primary" pending={signIn.pending}>
        Entrar
      </Button>
    </form>
  );
}
