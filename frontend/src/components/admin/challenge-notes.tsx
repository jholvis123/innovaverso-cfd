'use client';

import { type ChallengeNote, formErrors, hasRole, noteSchema } from '@innovaverso/contracts';
import { type FormEvent, useState } from 'react';
import { useOrg, useOrgPath } from '@/components/org-context';
import { Button } from '@/components/ui/button';
import { ConfirmButton } from '@/components/ui/dialog';
import { Field, Textarea } from '@/components/ui/field';
import { Panel, PanelTitle } from '@/components/ui/panel';
import { api } from '@/lib/api';
import { formatShort } from '@/lib/time';
import { useSubmit } from '@/lib/use-submit';
import { FormError } from './form-error';

/** Notas entre quienes organizan. Se guardan al momento, sin esperar al resto del reto. */
export function ChallengeNotes({ challengeId, initial }: { challengeId: string; initial: ChallengeNote[] }) {
  const { viewer, timeZone } = useOrg();
  const path = `${useOrgPath()}/admin/challenges/${challengeId}/notes`;
  const [notes, setNotes] = useState(initial);
  const [body, setBody] = useState('');
  const [error, setError] = useState<string>();
  const add = useSubmit(async () => {
    const note = await api.post<ChallengeNote>(path, { body });
    setNotes((list) => [note, ...list]);
    setBody('');
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const found = formErrors(noteSchema, { body }).body;
    setError(found);
    if (!found) add.run();
  };
  return (
    <Panel>
      <PanelTitle>Notas internas</PanelTitle>
      <p className="mt-1 text-muted">Solo las lee quien organiza. Los participantes no las ven.</p>
      <form onSubmit={submit} noValidate className="mt-4 flex flex-col items-start gap-3">
        <Field label="Nueva nota" small className="w-full" error={error ?? add.error?.fields.body}>
          <Textarea
            rows={2}
            value={body}
            onChange={(event) => {
              setBody(event.target.value);
              setError(undefined);
            }}
          />
        </Field>
        <FormError error={add.error} shown={['body']} />
        <Button type="submit" size="sm" pending={add.pending}>
          Añadir nota
        </Button>
      </form>
      {notes.length > 0 && (
        <ul className="mt-4">
          {notes.map((note) => (
            <li key={note.id} className="border-line border-t py-3 last:pb-0">
              <div className="flex items-center gap-3">
                <span className="min-w-0 flex-1 wrap-anywhere">
                  <strong className="font-bold">{note.who}</strong>{' '}
                  <time dateTime={note.at} className="text-muted text-note">
                    {formatShort(note.at, timeZone)}
                  </time>
                </span>
                {(note.mine || hasRole(viewer?.role, 'admin')) && (
                  <ConfirmButton
                    look="link"
                    className="px-2"
                    title="¿Borrar esta nota?"
                    description="No se puede deshacer."
                    confirm="Borrar"
                    onConfirm={async () => {
                      await api.delete(`${path}/${note.id}`);
                      setNotes((list) => list.filter((item) => item.id !== note.id));
                    }}
                  >
                    Borrar
                  </ConfirmButton>
                )}
              </div>
              <p className="whitespace-pre-line wrap-anywhere">{note.body}</p>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
