'use client';

import {
  type AdminEvent,
  type ChallengeModule,
  type EventMode,
  type EventSettingsInput,
  eventModeLabels,
  eventSettingsSchema,
  formErrors,
  RATING_MODES,
  type RatingMode,
  REGISTRATIONS,
  type Registration,
  ratingModeLabels,
  registrationDescriptions,
  registrationLabels,
} from '@innovaverso/contracts';
import { X } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { type FormEvent, type ReactNode, useId, useRef, useState } from 'react';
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
  /** Vacío: sin tope. */
  maxPeople: string;
  /** Separados por comas o en varias líneas. */
  emailDomains: string;
  maxTeamSize: string;
  maxTeams: string;
  teamCreation: boolean;
  nameChanges: boolean;
  divisions: { key: string; id?: string; name: string }[];
  publicScoreboard: boolean;
  freezes: boolean;
  freezeAt: string;
  answerPrefix: string;
  showSubmissions: boolean;
  /** Al gastar los intentos, se recuperan después de una espera. */
  retries: boolean;
  retryMinutes: string;
  ratings: RatingMode;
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
    maxPeople: event.maxPeople === null ? '' : String(event.maxPeople),
    emailDomains: event.emailDomains.join(', '),
    maxTeamSize: String(event.maxTeamSize),
    maxTeams: event.maxTeams === null ? '' : String(event.maxTeams),
    teamCreation: event.teamCreation,
    nameChanges: event.nameChanges,
    divisions: event.divisions.map(({ id, name }) => ({ key: id, id, name })),
    publicScoreboard: event.publicScoreboard,
    freezes: event.freezeAt !== null,
    freezeAt: toLocalInput(event.freezeAt ?? suggested, timeZone),
    answerPrefix: event.answerPrefix,
    showSubmissions: event.showSubmissions,
    retries: event.retryMinutes !== null,
    retryMinutes: String(event.retryMinutes ?? 10),
    ratings: event.ratings,
  };
}

const listOf = (text: string) => text.split(/[\s,;]+/).filter(Boolean);
const seats = (text: string) => (text.trim() ? toNumber(text) : null);
/** Con estas formas de inscripción, la gente entra por su cuenta. */
const isSelfService = (registration: Registration) => registration === 'open' || registration === 'code';

function toInput(values: Values, timeZone: string): EventSettingsInput {
  const { freezes, freezeAt, retries, retryMinutes, divisions, startsAt, endsAt, ...rest } = values;
  const byTeams = rest.mode === 'teams';
  return {
    ...rest,
    startsAt: fromLocalInput(startsAt, timeZone),
    endsAt: fromLocalInput(endsAt, timeZone),
    maxPeople: seats(rest.maxPeople),
    emailDomains: listOf(rest.emailDomains),
    maxTeamSize: byTeams ? toNumber(rest.maxTeamSize) : 1,
    maxTeams: byTeams ? seats(rest.maxTeams) : null,
    freezeAt: freezes ? fromLocalInput(freezeAt, timeZone) : null,
    retryMinutes: retries ? toNumber(retryMinutes) : null,
    divisions: divisions.map(({ id, name }) => ({ ...(id && { id }), name })),
  };
}

/** Lo que da la API sobre un dominio de la lista se muestra en su campo, con el dominio que falla. */
function domainError(errors: Record<string, string>, text: string): string | undefined {
  const name = Object.keys(errors).find((key) => key.startsWith('emailDomains'));
  if (!name) return undefined;
  const wrong = listOf(text)[Number(name.split('.')[1])];
  return wrong ? `«${wrong}» no vale. ${errors[name]}` : errors[name];
}

export function SettingsForm(props: {
  event: AdminEvent;
  modules: ChallengeModule[];
  isModeLocked: boolean;
}) {
  const { event, modules, isModeLocked } = props;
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
        <div className="flex min-w-0 flex-col gap-5">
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
          </Section>
          <Section title="Retos">
            <ChallengeRules {...section} />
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
            {isSelfService(values.registration) && <Limits {...section} />}
          </Section>
          <Section title="Participación">
            <Choices
              legend="Se participa"
              value={values.mode}
              disabled={isModeLocked}
              hint={isModeLocked ? 'Ya hay participantes inscritos: no se puede cambiar.' : undefined}
              onChange={(mode) => update({ mode })}
              options={(['teams', 'individual'] as const).map((value) => ({
                value,
                label: eventModeLabels[value],
              }))}
            />
            {values.mode === 'teams' && <Teams {...section} />}
            <Option
              label={
                values.mode === 'teams'
                  ? 'Pueden cambiar su nombre y el de su equipo'
                  : 'Pueden cambiar su nombre'
              }
              hint="Si no, solo los cambia la organización."
              checked={values.nameChanges}
              onChange={(nameChanges) => update({ nameChanges })}
            />
            <Divisions {...section} modules={modules} />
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

/** Casilla con su explicación debajo. */
function Option(props: { label: string; hint: string; checked: boolean; onChange: (on: boolean) => void }) {
  const { label, hint, checked, onChange } = props;
  const id = useId();
  return (
    <div>
      <Checkbox checked={checked} aria-describedby={id} onChange={(input) => onChange(input.target.checked)}>
        <span className="font-semibold">{label}</span>
      </Checkbox>
      <p id={id} className="pl-7.5 text-muted text-note">
        {hint}
      </p>
    </div>
  );
}

interface SectionProps {
  values: Values;
  update: (changes: Partial<Values>) => void;
  errors: Record<string, string>;
}

/** Lo que vale para todos los retos del evento. */
function ChallengeRules({ values, update, errors }: SectionProps) {
  const team = values.mode === 'teams' ? 'Cada equipo' : 'Cada persona';
  return (
    <>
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
      <Option
        label="Pueden ver las respuestas que ya enviaron"
        hint={`${team} ve solo las suyas, en cada reto. Ayuda a no repetir un fallo.`}
        checked={values.showSubmissions}
        onChange={(showSubmissions) => update({ showSubmissions })}
      />
      <div>
        <Option
          label="Los intentos gastados se recuperan"
          hint="Para los retos con un límite de intentos. Si no, al gastarlos el reto queda cerrado."
          checked={values.retries}
          onChange={(retries) => update({ retries })}
        />
        {values.retries && (
          <Field label="Minutos de espera" className="mt-3 pl-7.5" error={errors.retryMinutes}>
            <Input
              type="number"
              inputMode="numeric"
              min={1}
              value={values.retryMinutes}
              onChange={(input) => update({ retryMinutes: input.target.value })}
              className="max-w-40"
            />
          </Field>
        )}
      </div>
      <Choices
        legend="Opiniones sobre los retos"
        stacked
        value={values.ratings}
        onChange={(ratings) => update({ ratings })}
        options={RATING_MODES.map((value) => ({ value, label: ratingModeLabels[value] }))}
        hint="Quien resuelve un reto puede decir si le gustó y por qué. Los comentarios solo los lee la organización."
      />
    </>
  );
}

/** Topes de quien se inscribe por su cuenta. */
function Limits({ values, update, errors }: SectionProps) {
  const withCode = values.registration === 'code';
  return (
    <>
      <Field
        label="Cupo de personas (opcional)"
        hint="Al llenarse, nadie más se inscribe. Las que añadas o invites tú no lo necesitan."
        error={errors.maxPeople}
      >
        <Input
          type="number"
          inputMode="numeric"
          min={1}
          placeholder="Sin límite"
          value={values.maxPeople}
          onChange={(input) => update({ maxPeople: input.target.value })}
          className="max-w-40"
        />
      </Field>
      <Field
        label="Solo correos de estos dominios (opcional)"
        hint={
          <>
            Por ejemplo: colegio.edu.bo, *.edu.bo. Vacío, vale cualquier correo.
            {withCode && values.emailDomains.trim() && ' Con esto, la inscripción con código pide el correo.'}{' '}
            La plataforma todavía no comprueba que el correo sea de quien lo escribe.
          </>
        }
        error={domainError(errors, values.emailDomains)}
      >
        <Input
          value={values.emailDomains}
          onChange={(input) => update({ emailDomains: input.target.value })}
          autoCapitalize="none"
          autoComplete="off"
          spellCheck={false}
        />
      </Field>
    </>
  );
}

function Teams({ values, update, errors }: SectionProps) {
  return (
    <>
      <div className="grid gap-x-4 gap-y-5 sm:grid-cols-2">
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
        <Field label="Cupo de equipos (opcional)" error={errors.maxTeams}>
          <Input
            type="number"
            inputMode="numeric"
            min={1}
            placeholder="Sin límite"
            value={values.maxTeams}
            onChange={(input) => update({ maxTeams: input.target.value })}
            className="max-w-40"
          />
        </Field>
      </div>
      <Option
        label="Los participantes arman sus equipos"
        hint="Crean el suyo, invitan con un código y pueden salir. Si no, los equipos los arma la organización y cada persona entra con el código del suyo."
        checked={values.teamCreation}
        onChange={(teamCreation) => update({ teamCreation })}
      />
    </>
  );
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

function Divisions({ values, update, errors, modules }: SectionProps & { modules: ChallengeModule[] }) {
  const { divisions } = values;
  const list = useRef<HTMLFieldSetElement>(null);
  // Módulos que solo veían divisiones que se están quitando: al guardar, no los vería nadie.
  const orphans = modules.filter(
    ({ divisionIds }) =>
      divisionIds?.length && !divisions.some((division) => division.id && divisionIds.includes(division.id)),
  );
  const add = () => {
    update({ divisions: [...divisions, { key: crypto.randomUUID(), name: '' }] });
    // El campo nuevo existe después de dibujar.
    requestAnimationFrame(() => [...(list.current?.querySelectorAll('input') ?? [])].at(-1)?.focus());
  };
  return (
    <fieldset ref={list} className="min-w-0">
      <legend className="mb-1 font-bold">Divisiones</legend>
      <p className="mb-3 text-muted text-note">
        Cursos, áreas o niveles. Cada una tiene su propia clasificación en el marcador. Si quitas una, quienes
        estaban en ella quedan sin división.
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
      {orphans.length > 0 && (
        <Notice tone="bad" className="mt-3">
          Al guardar, nadie verá {orphans.length === 1 ? 'el módulo' : 'los módulos'}{' '}
          {new Intl.ListFormat('es').format(orphans.map(({ name }) => `«${name}»`))}: solo{' '}
          {orphans.length === 1 ? 'lo veían' : 'los veían'} divisiones que estás quitando.
        </Notice>
      )}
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
      <Option
        label="Que se pueda ver sin entrar"
        hint="Sirve para proyectarlo o compartirlo. Los retos siguen siendo solo para inscritos."
        checked={values.publicScoreboard}
        onChange={(publicScoreboard) => update({ publicScoreboard })}
      />
      <div>
        <Option
          label="Congelarlo antes del final"
          hint="Deja de moverse para los participantes y mantiene la sorpresa. Tú sigues viendo los puntos reales."
          checked={values.freezes}
          onChange={(freezes) => update({ freezes })}
        />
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
