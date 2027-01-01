'use client';

import {
  type AdminChallenge,
  type ChallengeFile,
  type ChallengeInput,
  type ChallengeModule,
  type ChallengeState,
  challengeInputSchema,
  challengeStateLabels,
  formErrors,
  plural,
} from '@innovaverso/contracts';
import { useRouter } from 'next/navigation';
import { type FormEvent, useRef, useState } from 'react';
import { useOrg, useOrgPath } from '@/components/org-context';
import { Button } from '@/components/ui/button';
import { ConfirmButton } from '@/components/ui/dialog';
import { useToast } from '@/components/ui/toast';
import { ApiError, api } from '@/lib/api';
import { formatMoment } from '@/lib/time';
import { useDraft, useFieldErrors } from '@/lib/use-draft';
import { useNow } from '@/lib/use-now';
import { useSubmit } from '@/lib/use-submit';
import { ActionBar } from './action-bar';
import { AdminHeading } from './admin-heading';
import { ChallengeForm } from './challenge-form';
import { ChallengeNotes } from './challenge-notes';
import type { OtherChallenge } from './challenge-options';
import { ChallengePreview } from './challenge-preview';
import { RatingsPanel } from './challenge-ratings';
import { type ChangeChallenge, toInput, toValues } from './challenge-values';

const doneText: Record<ChallengeState, string> = {
  draft: 'Borrador guardado',
  visible: 'Reto publicado',
  hidden: 'Reto oculto',
};

const uploadTo = (path: string, id: string, file: File) => {
  const form = new FormData();
  form.append('file', file);
  return api.post<ChallengeFile>(`${path}/admin/challenges/${id}/files`, form);
};

export function ChallengeEditor(props: {
  challenge: AdminChallenge | null;
  others: OtherChallenge[];
  modules: ChallengeModule[];
}) {
  const { others, modules } = props;
  const { event, timeZone, now: loadedAt } = useOrg();
  const path = useOrgPath();
  const router = useRouter();
  const toast = useToast();
  const now = useNow(loadedAt, 15_000);
  const [saved, setSaved] = useState(props.challenge);
  const [files, setFiles] = useState(props.challenge?.files ?? []);
  /** Archivos de un reto que todavía no existe: se suben al guardarlo. */
  const [waiting, setWaiting] = useState<File[]>([]);
  const draft = useDraft(() => toValues(props.challenge, timeZone), waiting.length > 0);
  const { values, unsaved } = draft;
  const form = useRef<HTMLFormElement>(null);
  const [errors, setErrors] = useFieldErrors(form);
  const state = saved?.state ?? 'draft';

  const change: ChangeChallenge = (changes) => {
    draft.change(changes);
    setErrors({});
  };

  const create = async (input: ChallengeInput) => {
    const { id } = await api.post<{ id: string }>(`${path}/admin/challenges`, input);
    const failed: string[] = [];
    // El reto ya existe: si un archivo falla, se avisa y se puede volver a subir desde su página.
    for (const file of waiting) await uploadTo(path, id, file).catch(() => failed.push(file.name));
    if (failed.length > 0)
      toast(`No se pudo subir ${failed.join(', ')}. Vuelve a añadirlo.`, { sticky: true });
    draft.markSaved(values);
    setWaiting([]);
    router.replace(`/admin/retos/${id}`);
  };
  const update = async (id: string, input: ChallengeInput) => {
    await api.put(`${path}/admin/challenges/${id}`, input);
    // Se vuelve a leer: las pistas nuevas ya tienen su identificador.
    const fresh = await api.get<AdminChallenge>(`${path}/admin/challenges/${id}`);
    setSaved(fresh);
    draft.markSaved(toValues(fresh, timeZone));
  };
  const save = useSubmit(async (input: ChallengeInput) => {
    try {
      await (saved ? update(saved.id, input) : create(input));
      toast(input.state === state && saved ? 'Cambios guardados' : doneText[input.state]);
    } catch (failure) {
      if (failure instanceof ApiError) setErrors(failure.fields);
      throw failure;
    }
  });
  const submit = async (next: ChallengeState) => {
    const input = toInput(values, next, timeZone);
    const found = formErrors(challengeInputSchema, input);
    save.clear();
    setErrors(found);
    if (Object.keys(found).length === 0) await save.run(input);
  };

  const addFile = async (file: File) => {
    if (!saved) return setWaiting((list) => [...list, file]);
    const added = await uploadTo(path, saved.id, file);
    setFiles((list) => [...list, added]);
  };
  const removeFile = async (id: string) => {
    await api.delete(`${path}/admin/challenges/${saved!.id}/files/${id}`);
    setFiles((list) => list.filter((file) => file.id !== id));
  };

  const solves = saved?.solves ?? 0;
  const scheduled = state === 'visible' && saved?.publishAt && Date.parse(saved.publishAt) > now;
  const problem =
    save.error?.message ??
    (Object.keys(errors).length > 0 ? 'No se guardó: revisa los datos marcados.' : undefined);
  return (
    <>
      <AdminHeading
        title={saved ? saved.name : 'Nuevo reto'}
        back={{ href: '/admin/retos', label: 'Retos' }}
        intro={
          saved &&
          `${scheduled ? `Programado: aparece el ${formatMoment(saved.publishAt!, timeZone)}` : challengeStateLabels[state]}${
            solves > 0 ? `, ${plural(solves, 'acierto', 'aciertos')}` : ''
          }`
        }
      />
      <div className="grid items-start gap-5 xl:grid-cols-[1.35fr_1fr]">
        <form
          ref={form}
          noValidate
          onSubmit={(event: FormEvent) => {
            event.preventDefault();
            submit(state);
          }}
          className="flex min-w-0 flex-col gap-6 rounded-[18px] border border-line bg-card p-5 sm:p-6.5"
        >
          {/* Enter en un campo guarda sin cambiar si el reto está publicado. */}
          <button type="submit" hidden />
          <ChallengeForm
            values={values}
            change={change}
            errors={errors}
            others={others}
            modules={modules}
            isNew={!saved}
            files={files}
            waiting={waiting}
            onAddFile={addFile}
            onRemoveFile={removeFile}
            onRemoveWaiting={(file) => setWaiting((list) => list.filter((item) => item !== file))}
          />
          {saved && (
            <div className="border-line border-t pt-5">
              <ConfirmButton
                look="danger"
                title={`¿Borrar «${saved.name}»?`}
                description={
                  solves > 0
                    ? `Se borra con sus pistas, sus archivos y sus ${plural(solves, 'acierto', 'aciertos')}: quienes lo resolvieron pierden esos puntos. No se puede deshacer.`
                    : 'Se borra con sus pistas y sus archivos. No se puede deshacer.'
                }
                confirm="Borrar el reto"
                onConfirm={async () => {
                  await api.delete(`${path}/admin/challenges/${saved.id}`);
                  draft.markSaved(values);
                  toast('Reto borrado');
                  router.replace('/admin/retos');
                }}
              >
                Borrar el reto
              </ConfirmButton>
            </div>
          )}
        </form>
        <ChallengePreview values={values} files={[...files, ...waiting]} solves={solves} />
      </div>
      {saved && (
        <div className="mt-5 grid items-start gap-5 xl:grid-cols-2">
          <ChallengeNotes challengeId={saved.id} initial={saved.notes} />
          {(event.ratings !== 'off' || saved.ratings.up + saved.ratings.down > 0) && (
            <RatingsPanel ratings={saved.ratings} />
          )}
        </div>
      )}
      <ActionBar
        error={problem}
        status={unsaved ? 'Tienes cambios sin guardar.' : saved ? 'Todo está guardado.' : ''}
      >
        {state === 'visible' && (
          <ConfirmButton
            size="md"
            danger={false}
            title="¿Ocultar el reto?"
            description={
              solves > 0
                ? `Los participantes dejarán de verlo. Mientras esté oculto, los puntos de ${plural(solves, 'acierto', 'aciertos')} no cuentan; vuelven al publicarlo otra vez.`
                : 'Los participantes dejarán de verlo hasta que lo publiques otra vez.'
            }
            confirm="Ocultar"
            onConfirm={() => submit('hidden')}
          >
            Ocultar
          </ConfirmButton>
        )}
        <Button
          look={state === 'visible' ? 'primary' : 'plain'}
          pending={save.pending}
          onClick={() => submit(state)}
        >
          {state === 'draft' ? 'Guardar borrador' : 'Guardar cambios'}
        </Button>
        {state !== 'visible' && (
          <Button look="primary" pending={save.pending} onClick={() => submit('visible')}>
            Publicar
          </Button>
        )}
      </ActionBar>
    </>
  );
}
