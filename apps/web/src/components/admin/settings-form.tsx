'use client';

import {
  type AdminEvent,
  type EventMode,
  type EventSettingsInput,
  eventModeLabels,
  eventSettingsSchema,
  formErrors,
  REGISTRATIONS,
  type Registration,
  registrationDescriptions,
  registrationLabels,
} from '@innovaverso/contracts';
import { X } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { type FormEvent, type ReactNode, useRef, useState } from 'react';
import { useOrg, useOrgPath } from '@/components/org-context';
import { Button, IconButton } from '@/components/ui/button';
import { ConfirmButton } from '@/components/ui/dialog';
import { Checkbox, Choices, Field, FieldError, Input, Textarea } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { Panel, PanelTitle } from '@/components/ui/panel';
import { useToast } from '@/components/ui/toast';
import { ApiError, api } from '@/lib/api';
import { formatCode } from '@/lib/format';
import { toNumber } from '@/lib/number';
import { formatMoment, fromLocalInput, toLocalInput, zoneName } from '@/lib/time';
import { useDraft, useFieldErrors } from '@/lib/use-draft';
import { useNow } from '@/lib/use-now';
import { useSubmit } from '@/lib/use-submit';
import { ActionBar } from './action-bar';
import { CopyInvite } from './copy-invite';

/** Los ajustes tal como se escriben: las horas son las de la organización. */
interface Values {
  name: string;
  description: string;
  startsAt: string;
  endsAt: string;
  mode: EventMode;
  registration: Registration;
  maxTeamSize: string;
  divisions: { key: string; id?: string; name: string }[];
  publicScoreboard: boolean;
  freezes: boolean;
  freezeAt: string;
  answerPrefix: string;
}

const hour = 3_600_000;

function toValues(event: AdminEvent, timeZone: string): Values {
  const [start, end] = [Date.parse(event.startsAt), Date.parse(event.endsAt)];
  // Se propone la última hora o, en un evento corto, la segunda mitad.
  const suggested = new Date(Math.max(end - hour, (start + end) / 2)).toISOString();
  return {
    name: event.name,
    description: event.description,
    startsAt: toLocalInput(event.startsAt, timeZone),
    endsAt: toLocalInput(event.endsAt, timeZone),
    mode: event.mode,
    registration: event.registration,
    maxTeamSize: String(event.maxTeamSize),
    divisions: event.divisions.map(({ id, name }) => ({ key: id, id, name })),
    publicScoreboard: event.publicScoreboard,
    freezes: event.freezeAt !== null,
    freezeAt: toLocalInput(event.freezeAt ?? suggested, timeZone),
    answerPrefix: event.answerPrefix,
  };
}

function toInput(values: Values, timeZone: string): EventSettingsInput {
  const { freezes, freezeAt, divisions, maxTeamSize, startsAt, endsAt, ...rest } = values;
  return {
    ...rest,
    startsAt: fromLocalInput(startsAt, timeZone),
    endsAt: fromLocalInput(endsAt, timeZone),
    maxTeamSize: rest.mode === 'teams' ? toNumber(maxTeamSize) : 1,
    freezeAt: freezes ? fromLocalInput(freezeAt, timeZone) : null,
    divisions: divisions.map(({ id, name }) => ({ ...(id && { id }), name })),
  };
}

export function SettingsForm({ event, hasTeams }: { event: AdminEvent; hasTeams: boolean }) {
  const { timeZone } = useOrg();
  const path = useOrgPath();
  const router = useRouter();
  const toast = useToast();
  const { values, unsaved, change, changeSaved, markSaved, discard } = useDraft(() =>
    toValues(event, timeZone),
  );
  const form = useRef<HTMLFormElement>(null);
  const [errors, setErrors] = useFieldErrors(form);

  const save = useSubmit(async (input: EventSettingsInput) => {
    try {
      await api.put(`${path}/admin/event`, input);
    } catch (failure) {
      if (failure instanceof ApiError) setErrors(failure.fields);
      throw failure;
    }
    // Se vuelve a leer: las divisiones nuevas ya tienen su identificador.
    markSaved(toValues(await api.get<AdminEvent>(`${path}/admin/event`), timeZone));
    toast('Ajustes guardados');
    router.refresh();
  });
  const submit = (submitted: FormEvent) => {
    submitted.preventDefault();
    const input = toInput(values, timeZone);
    const found = formErrors(eventSettingsSchema, input);
    save.clear();
    setErrors(found);
    if (Object.keys(found).length === 0) save.run(input);
  };
  const update = (changes: Partial<Values>) => {
    change(changes);
    setErrors({});
  };
  const section = { values, update, errors };
  const problem =
    save.error?.message ??
    (Object.keys(errors).length > 0 ? 'No se guardó: revisa los datos marcados.' : undefined);

  return (
    <form ref={form} onSubmit={submit} noValidate>
      <div className="grid items-start gap-5 xl:grid-cols-2">
        <Section title="Evento">
          <Field label="Nombre" error={errors.name}>
            <Input value={values.name} onChange={(input) => update({ name: input.target.value })} />
          </Field>
          <Field
            label="Descripción"
            hint="Se lee al entrar a la página, antes de los retos. Puedes usar Markdown."
            error={errors.description}
          >
            <Textarea
              rows={5}
              value={values.description}
              onChange={(input) => update({ description: input.target.value })}
            />
          </Field>
          <div className="grid gap-x-4 gap-y-5 sm:grid-cols-2">
            <Field label="Empieza" error={errors.startsAt}>
              <Input
                type="datetime-local"
                value={values.startsAt}
                onChange={(input) => update({ startsAt: input.target.value })}
              />
            </Field>
            <Field label="Termina" error={errors.endsAt}>
              <Input
                type="datetime-local"
                value={values.endsAt}
                onChange={(input) => update({ endsAt: input.target.value })}
              />
            </Field>
          </div>
          <p className="-mt-3 text-muted text-note">
            Hora de {zoneName(timeZone)}. La zona se cambia en Marca.
          </p>
          <Field
            label="Inicio de las respuestas"
            hint={`Las respuestas se escriben así: ${values.answerPrefix || 'flag'}{...}. Cambiarlo no modifica las que ya escribiste en los retos.`}
            error={errors.answerPrefix}
          >
            <Input
              value={values.answerPrefix}
              onChange={(input) => update({ answerPrefix: input.target.value })}
              autoCapitalize="none"
              spellCheck={false}
              className="max-w-60 font-mono"
            />
          </Field>
        </Section>
        <div className="flex min-w-0 flex-col gap-5">
          <Section title="Inscripción">
            <Choices
              legend="Quién puede entrar"
              stacked
              value={values.registration}
              onChange={(registration) => update({ registration })}
              options={REGISTRATIONS.map((value) => ({
                value,
                label: registrationLabels[value],
                detail: registrationDescriptions[value],
              }))}
            />
            {event.registration === 'code' && values.registration === 'code' && <JoinCode event={event} />}
            <Choices
              legend="Se participa"
              value={values.mode}
              disabled={hasTeams}
              hint={hasTeams ? 'Ya hay participantes inscritos: no se puede cambiar.' : undefined}
              onChange={(mode) => update({ mode })}
              options={(['teams', 'individual'] as const).map((value) => ({
                value,
                label: eventModeLabels[value],
              }))}
            />
            {values.mode === 'teams' && (
              <Field label="Personas por equipo, como máximo" error={errors.maxTeamSize}>
                <Input
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={20}
                  value={values.maxTeamSize}
                  onChange={(input) => update({ maxTeamSize: input.target.value })}
                  className="max-w-40"
                />
              </Field>
            )}
            <Divisions {...section} />
          </Section>
          <Section title="Marcador">
            <Scoreboard
              {...section}
              event={event}
              onUnfrozen={() => {
                changeSaved({ freezes: false });
                router.refresh();
              }}
            />
          </Section>
        </div>
      </div>
      <ActionBar error={problem} status={unsaved ? 'Tienes cambios sin guardar.' : 'Todo está guardado.'}>
        {unsaved && (
          <Button
            disabled={save.pending}
            onClick={() => {
              discard();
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

const Section = ({ title, children }: { title: string; children: ReactNode }) => (
  <Panel className="flex flex-col gap-5.5">
    <PanelTitle>{title}</PanelTitle>
    {children}
  </Panel>
);

interface SectionProps {
  values: Values;
  update: (changes: Partial<Values>) => void;
  errors: Record<string, string>;
}

/** El código no espera a «Guardar»: se cambia al confirmar. */
function JoinCode({ event }: { event: AdminEvent }) {
  const path = useOrgPath();
  const toast = useToast();
  const [code, setCode] = useState(event.joinCode);
  const text = formatCode(code);
  return (
    <div className="rounded-xl border border-line px-4 py-3">
      <div className="flex flex-wrap items-baseline gap-x-4">
        <span className="font-bold">Código para inscribirse</span>
        <code className="font-mono text-xl tracking-wider">{text}</code>
      </div>
      <div className="mt-2.5 flex flex-wrap gap-2.5">
        <CopyInvite code={text} />
        <ConfirmButton
          danger={false}
          title="¿Cambiar el código?"
          description="El código y el enlace anteriores dejan de servir. Quienes ya se inscribieron no notan nada."
          confirm="Cambiar el código"
          onConfirm={async () => {
            const { joinCode } = await api.post<{ joinCode: string }>(`${path}/admin/event/code`);
            setCode(joinCode);
            toast('Código nuevo listo');
          }}
        >
          Cambiar el código
        </ConfirmButton>
      </div>
    </div>
  );
}

function Divisions({ values, update, errors }: SectionProps) {
  const { divisions } = values;
  const list = useRef<HTMLFieldSetElement>(null);
  const add = () => {
    update({ divisions: [...divisions, { key: crypto.randomUUID(), name: '' }] });
    // El campo nuevo existe después de dibujar.
    requestAnimationFrame(() => [...(list.current?.querySelectorAll('input') ?? [])].at(-1)?.focus());
  };
  return (
    <fieldset ref={list} className="min-w-0">
      <legend className="mb-1 font-bold">Divisiones</legend>
      <p className="mb-3 text-muted text-note">
        Cursos, áreas o niveles. Cada una tiene su propia clasificación en el marcador. Si quitas una, sus
        equipos quedan sin división.
      </p>
      <div className="flex flex-col gap-2.5">
        {divisions.map((division, index) => (
          <div key={division.key}>
            <span className="flex gap-2">
              <Input
                aria-label={`División ${index + 1}`}
                aria-invalid={!!errors[`divisions.${index}.name`] || undefined}
                value={division.name}
                onChange={(input) =>
                  update({
                    divisions: divisions.map((item) =>
                      item.key === division.key ? { ...item, name: input.target.value } : item,
                    ),
                  })
                }
              />
              <IconButton
                label={`Quitar ${division.name || `la división ${index + 1}`}`}
                className="size-12 rounded-[10px]"
                onClick={() => update({ divisions: divisions.filter((item) => item.key !== division.key) })}
              >
                <X aria-hidden className="size-4.5" />
              </IconButton>
            </span>
            <FieldError>{errors[`divisions.${index}.name`]}</FieldError>
          </div>
        ))}
      </div>
      <FieldError>{errors.divisions}</FieldError>
      {divisions.length < 40 && (
        <Button size="sm" className={divisions.length > 0 ? 'mt-3' : undefined} onClick={add}>
          Añadir una división
        </Button>
      )}
    </fieldset>
  );
}

function Scoreboard(props: SectionProps & { event: AdminEvent; onUnfrozen: () => void }) {
  const { values, update, errors, event, onUnfrozen } = props;
  const { timeZone, now: loadedAt } = useOrg();
  const path = useOrgPath();
  const toast = useToast();
  const now = useNow(loadedAt, 15_000);
  const frozen = event.freezeAt !== null && Date.parse(event.freezeAt) <= now;
  return (
    <>
      <div>
        <Checkbox
          checked={values.publicScoreboard}
          onChange={(input) => update({ publicScoreboard: input.target.checked })}
        >
          <span className="font-semibold">Que se pueda ver sin entrar</span>
        </Checkbox>
        <p className="pl-7.5 text-muted text-note">
          Sirve para proyectarlo o compartirlo. Los retos siguen siendo solo para inscritos.
        </p>
      </div>
      <div>
        <Checkbox checked={values.freezes} onChange={(input) => update({ freezes: input.target.checked })}>
          <span className="font-semibold">Congelarlo antes del final</span>
        </Checkbox>
        <p className="pl-7.5 text-muted text-note">
          Deja de moverse para los participantes y mantiene la sorpresa. Tú sigues viendo los puntos reales.
        </p>
        {values.freezes && (
          <Field label="Desde" className="mt-3 pl-7.5" error={errors.freezeAt}>
            <Input
              type="datetime-local"
              value={values.freezeAt}
              onChange={(input) => update({ freezeAt: input.target.value })}
              className="max-w-75"
            />
          </Field>
        )}
      </div>
      {frozen && (
        <Notice
          action={
            <ConfirmButton
              danger={false}
              title="¿Mostrar los resultados reales?"
              description="El marcador vuelve a moverse y todos ven los puntos actuales."
              confirm="Mostrarlos"
              onConfirm={async () => {
                await api.post(`${path}/admin/event/unfreeze`);
                toast('El marcador ya muestra los resultados reales');
                onUnfrozen();
              }}
            >
              Mostrar los resultados
            </ConfirmButton>
          }
        >
          El marcador está congelado desde el {formatMoment(event.freezeAt!, timeZone)}.
        </Notice>
      )}
    </>
  );
}
