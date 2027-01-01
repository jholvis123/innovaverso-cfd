'use client';

import { type ChangeEmailInput, changeEmailSchema, formErrors } from '@innovaverso/contracts';
import { useRouter } from 'next/navigation';
import { type FormEvent, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { PasswordInput } from '@/components/ui/password-input';
import { api } from '@/lib/api';
import { useSubmit } from '@/lib/use-submit';

/** Cambia el correo con el que se entra. Pide la contraseña: una sesión abierta no basta. */
export function ChangeEmail() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [done, setDone] = useState('');
  const save = useSubmit(async (input: ChangeEmailInput) => {
    await api.put('/session/email', input);
    setDone(input.email.trim());
    setEmail('');
    setPassword('');
    router.refresh();
  });
  const submit = (submitted: FormEvent) => {
    submitted.preventDefault();
    setDone('');
    const input = { email, password };
    const found = formErrors(changeEmailSchema, input);
    setErrors(found);
    if (Object.keys(found).length === 0) save.run(input);
  };
  const problems = { ...errors, ...save.error?.fields };
  return (
    <form onSubmit={submit} noValidate className="mt-4 flex max-w-105 flex-col gap-5">
      {done && <Notice tone="good">Listo: ahora entras con {done}.</Notice>}
      {save.error && Object.keys(save.error.fields).length === 0 && (
        <Notice tone="bad">{save.error.message}</Notice>
      )}
      <Field
        label="Correo nuevo"
        hint="Sirve para entrar en todas las organizaciones donde participas."
        error={problems.email}
      >
        <Input
          type="email"
          value={email}
          onChange={(input) => setEmail(input.target.value)}
          autoComplete="email"
          spellCheck={false}
        />
      </Field>
      <Field label="Tu contraseña" error={problems.password}>
        <PasswordInput
          value={password}
          onChange={(input) => setPassword(input.target.value)}
          autoComplete="current-password"
        />
      </Field>
      <Button type="submit" pending={save.pending} className="self-start">
        Cambiar el correo
      </Button>
    </form>
  );
}
