'use client';

import { type BrandInput, brandSchema, formErrors, type PackItem } from '@innovaverso/contracts';
import { useRouter } from 'next/navigation';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import { AccentChoices, LogoInput, logoProblem, ThemeChoices } from '@/components/brand/brand-fields';
import { useOrg, useOrgPath } from '@/components/org-context';
import { BoardPreview } from '@/components/platform/board-preview';
import { Button } from '@/components/ui/button';
import { Field, Input, Textarea } from '@/components/ui/field';
import { Panel } from '@/components/ui/panel';
import { useToast } from '@/components/ui/toast';
import { ZoneSelect } from '@/components/ui/zone-select';
import { ApiError, api } from '@/lib/api';
import { useDraft, useFieldErrors } from '@/lib/use-draft';
import { useSubmit } from '@/lib/use-submit';
import { ActionBar } from './action-bar';

/** Logotipo elegido y todavía sin guardar; `null`, para quitar el que hay. */
type NewLogo = { file: File; url: string } | null | undefined;

export function BrandForm({ address, challenges }: { address: string; challenges: PackItem[] }) {
  const { name, accent, theme, timeZone, welcome, logoUrl, event, now } = useOrg();
  const path = useOrgPath();
  const router = useRouter();
  const toast = useToast();
  const form = useRef<HTMLFormElement>(null);
  const [logo, setLogo] = useState<NewLogo>();
  const { values, unsaved, change, markSaved, discard } = useDraft<BrandInput>(
    { name, accent, theme, timeZone, welcome },
    logo !== undefined,
  );
  const [errors, setErrors] = useFieldErrors(form);
  useEffect(() => () => URL.revokeObjectURL(logo?.url ?? ''), [logo]);
  const shownLogo = logo === undefined ? logoUrl : (logo?.url ?? null);

  const save = useSubmit(async () => {
    try {
      await api.put(`${path}/admin/brand`, values);
      markSaved(values);
      if (logo) {
        const body = new FormData();
        body.append('file', logo.file);
        await api.post(`${path}/admin/logo`, body);
      } else if (logo === null) await api.delete(`${path}/admin/logo`);
    } catch (failure) {
      if (failure instanceof ApiError) setErrors(failure.fields);
      throw failure;
    }
    setLogo(undefined);
    toast('Marca guardada');
    router.refresh();
  });
  const submit = (submitted: FormEvent) => {
    submitted.preventDefault();
    const found = formErrors(brandSchema, values);
    save.clear();
    setErrors(found);
    if (Object.keys(found).length === 0) save.run();
  };
  const update = (changes: Partial<BrandInput>) => {
    change(changes);
    setErrors({});
  };
  const pickLogo = (file: File) => {
    const problem = logoProblem(file);
    setErrors(problem ? { file: problem } : {});
    if (!problem) setLogo({ file, url: URL.createObjectURL(file) });
  };
  const problem =
    save.error?.message ??
    (Object.keys(errors).length > 0 ? 'No se guardó: revisa los datos marcados.' : undefined);

  return (
    <form ref={form} onSubmit={submit} noValidate>
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,460px)_minmax(0,1fr)]">
        <Panel className="flex flex-col gap-5.5">
          <Field
            label="Nombre de la organización"
            hint={`La dirección, ${address}, no cambia.`}
            error={errors.name}
          >
            <Input value={values.name} onChange={(input) => update({ name: input.target.value })} />
          </Field>
          <AccentChoices value={values.accent} onChange={(next) => update({ accent: next })} />
          <div>
            <LogoInput
              fileName={logo?.file.name ?? (shownLogo ? 'Cambiar la imagen' : null)}
              onPick={pickLogo}
              error={errors.file}
              disabled={save.pending}
            />
            {shownLogo && (
              <Button
                look="link"
                size="sm"
                // Si el elegido aún no se guardó, se vuelve al que había.
                onClick={() => setLogo(logo && logoUrl ? undefined : logoUrl ? null : undefined)}
              >
                {logo ? 'No usar esta imagen' : 'Quitar el logotipo'}
              </Button>
            )}
          </div>
          <ThemeChoices value={values.theme} onChange={(next) => update({ theme: next })} />
          <ZoneSelect
            value={values.timeZone}
            onChange={(zone) => update({ timeZone: zone })}
            error={errors.timeZone}
          />
          <Field
            label="Bienvenida (opcional)"
            hint="Se lee en la portada de tu página. Puedes usar Markdown."
            error={errors.welcome}
          >
            <Textarea
              rows={5}
              value={values.welcome}
              onChange={(input) => update({ welcome: input.target.value })}
            />
          </Field>
        </Panel>
        <BoardPreview
          className="xl:sticky xl:top-8"
          brand={{
            name: values.name,
            accent: values.accent,
            theme: values.theme,
            logoUrl: shownLogo,
            eventName: event.name,
          }}
          address={address}
          challenges={challenges}
          now={now}
        />
      </div>
      <ActionBar error={problem} status={unsaved ? 'Tienes cambios sin guardar.' : 'Todo está guardado.'}>
        {unsaved && (
          <Button
            disabled={save.pending}
            onClick={() => {
              discard();
              setLogo(undefined);
              setErrors({});
              save.clear();
            }}
          >
            Descartar
          </Button>
        )}
        <Button type="submit" look="primary" pending={save.pending}>
          Guardar cambios
        </Button>
      </ActionBar>
    </form>
  );
}
