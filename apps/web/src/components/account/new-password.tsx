'use client';

import { type FormEvent, useState } from 'react';
import { useOrgPath } from '@/components/org-context';
import { FormPage } from '@/components/site/form-page';
import { Button, ButtonLink } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { PasswordInput } from '@/components/ui/password-input';
import { api } from '@/lib/api';
import { useLinkHash } from '@/lib/use-link-hash';
import { useSubmit } from '@/lib/use-submit';

/** Contraseña nueva con el enlace que entrega la organización. */
export function NewPassword() {
  const path = useOrgPath();
  const token = useLinkHash({ secret: true });
  const [password, setPassword] = useState('');
  const [done, setDone] = useState(false);
  const save = useSubmit(() => api.post(`${path}/password-links`, { token, password }));

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (await save.run()) setDone(true);
  };
  if (done)
    return (
      <FormPage title="Contraseña cambiada">
        <p>Ya puedes entrar con tu contraseña nueva. Las sesiones que tenías abiertas se cerraron.</p>
        <ButtonLink href="/entrar" look="primary" className="mt-5">
          Entrar
        </ButtonLink>
      </FormPage>
    );
  if (token === '')
    return (
      <FormPage title="Contraseña nueva">
        <p>Al enlace le falta una parte. Cópialo completo y vuelve a abrirlo.</p>
      </FormPage>
    );
  return (
    <FormPage title="Contraseña nueva" intro="El enlace sirve una sola vez.">
      <form onSubmit={submit} noValidate className="flex flex-col gap-5">
        {save.error && !save.error.fields.password && <Notice tone="bad">{save.error.message}</Notice>}
        <Field label="Contraseña" hint="Al menos 8 caracteres." error={save.error?.fields.password}>
          <PasswordInput
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            autoComplete="new-password"
          />
        </Field>
        <Button type="submit" look="primary" pending={save.pending || token === null}>
          Guardar la contraseña
        </Button>
      </form>
    </FormPage>
  );
}
