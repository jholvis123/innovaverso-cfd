'use client';

import { type FormEvent, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { PasswordInput } from '@/components/ui/password-input';
import { api } from '@/lib/api';
import { useSubmit } from '@/lib/use-submit';

export function ChangePassword() {
  const [currentPassword, setCurrent] = useState('');
  const [newPassword, setNew] = useState('');
  const [done, setDone] = useState(false);
  const save = useSubmit(() => api.post('/session/password', { currentPassword, newPassword }));
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setDone(false);
    if (!(await save.run())) return;
    setCurrent('');
    setNew('');
    setDone(true);
  };
  const { fields = {} } = save.error ?? {};
  return (
    <form onSubmit={submit} noValidate className="mt-4 flex max-w-105 flex-col gap-5">
      {done && <Notice tone="good">Contraseña cambiada. Se cerraron tus otras sesiones.</Notice>}
      {save.error && Object.keys(fields).length === 0 && <Notice tone="bad">{save.error.message}</Notice>}
      <Field label="Contraseña actual" error={fields.currentPassword}>
        <PasswordInput
          value={currentPassword}
          onChange={(event) => setCurrent(event.target.value)}
          autoComplete="current-password"
        />
      </Field>
      <Field label="Contraseña nueva" error={fields.newPassword}>
        <PasswordInput
          value={newPassword}
          onChange={(event) => setNew(event.target.value)}
          autoComplete="new-password"
        />
      </Field>
      <Button type="submit" look="primary" pending={save.pending} className="self-start">
        Cambiar la contraseña
      </Button>
    </form>
  );
}
