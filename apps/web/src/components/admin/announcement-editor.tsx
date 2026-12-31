'use client';

import { type Announcement, announcementSchema, formErrors } from '@innovaverso/contracts';
import { type FormEvent, useState } from 'react';
import { useLiveData } from '@/components/live/live-provider';
import { useOrg, useOrgPath } from '@/components/org-context';
import { Button } from '@/components/ui/button';
import { ConfirmButton } from '@/components/ui/dialog';
import { Field, Input, Textarea } from '@/components/ui/field';
import { Markdown } from '@/components/ui/markdown';
import { Empty, Notice } from '@/components/ui/notice';
import { Panel, PanelTitle } from '@/components/ui/panel';
import { useToast } from '@/components/ui/toast';
import { api } from '@/lib/api';
import { formatMoment } from '@/lib/time';
import { useSubmit } from '@/lib/use-submit';

export function AnnouncementEditor({ initial }: { initial: Announcement[] }) {
  const { timeZone } = useOrg();
  const path = useOrgPath();
  const toast = useToast();
  const [announcements, reload] = useLiveData(`${path}/announcements`, initial, ['announcement']);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const publish = useSubmit(async () => {
    await api.post(`${path}/admin/announcements`, { title, body });
    setTitle('');
    setBody('');
    reload();
  });
  const submit = (submitted: FormEvent) => {
    submitted.preventDefault();
    const found = formErrors(announcementSchema, { title, body });
    setErrors(found);
    if (Object.keys(found).length === 0) publish.run();
  };
  return (
    <div className="grid items-start gap-5 xl:grid-cols-[1fr_1.25fr]">
      <Panel>
        <PanelTitle>Publicar un aviso</PanelTitle>
        <form onSubmit={submit} noValidate className="mt-4 flex flex-col gap-5">
          <Field label="Título" error={errors.title}>
            <Input
              value={title}
              onChange={(input) => setTitle(input.target.value)}
              placeholder="Publicamos una pista gratis"
            />
          </Field>
          <Field label="Texto (opcional)" hint="Puedes usar Markdown." error={errors.body}>
            <Textarea rows={5} value={body} onChange={(input) => setBody(input.target.value)} />
          </Field>
          {publish.error && <Notice tone="bad">{publish.error.message}</Notice>}
          <Button type="submit" look="primary" className="self-start" pending={publish.pending}>
            Publicar
          </Button>
        </form>
      </Panel>
      {announcements.length === 0 ? (
        <Empty>Todavía no publicaste ninguno.</Empty>
      ) : (
        <div className="flex min-w-0 flex-col gap-4">
          {announcements.map((announcement) => (
            <Panel key={announcement.id}>
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <PanelTitle className="wrap-anywhere">{announcement.title}</PanelTitle>
                  <time dateTime={announcement.at} className="text-muted text-note">
                    {formatMoment(announcement.at, timeZone)}
                  </time>
                </div>
                <ConfirmButton
                  title={`¿Borrar «${announcement.title}»?`}
                  description="Deja de verse en la página. Quienes ya lo leyeron no reciben ningún mensaje."
                  confirm="Borrar"
                  onConfirm={async () => {
                    await api.delete(`${path}/admin/announcements/${announcement.id}`);
                    toast('Aviso borrado');
                    reload();
                  }}
                >
                  Borrar
                </ConfirmButton>
              </div>
              {announcement.body && <Markdown className="mt-3">{announcement.body}</Markdown>}
            </Panel>
          ))}
        </div>
      )}
    </div>
  );
}
