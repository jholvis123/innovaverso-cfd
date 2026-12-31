'use client';

import {
  type Accent,
  type CreateOrganizationInput,
  createOrganizationSchema,
  type EventMode,
  formErrors,
  type OrgKind,
  type Pack,
  type PackItem,
  type Registration,
  slugify,
  type Theme,
} from '@innovaverso/contracts';
import { type FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import { logoProblem } from '@/components/brand/brand-fields';
import { Sky } from '@/components/brand/sky';
import { Button } from '@/components/ui/button';
import { Notice } from '@/components/ui/notice';
import { ApiError, api } from '@/lib/api';
import { fromLocalInput, toLocalInput } from '@/lib/time';
import { useSubmit } from '@/lib/use-submit';
import { BoardPreview } from './board-preview';
import { PageReady } from './page-ready';
import { AccountStep, BrandStep, EventStep, OrganizationStep, PackStep } from './wizard-steps';

export interface WizardValues {
  kind: OrgKind;
  name: string;
  slug: string;
  accent: Accent;
  theme: Theme;
  eventName: string;
  startsAt: string;
  endsAt: string;
  timeZone: string;
  mode: EventMode;
  registration: Registration;
  /** Separadas con comas, como las escribe la persona. */
  divisions: string;
  pack: Pack;
  personName: string;
  email: string;
  password: string;
}
export type Change = (changes: Partial<WizardValues>) => void;

const steps = [
  { id: 'organization', label: 'Organización', fields: ['kind', 'name', 'slug'] },
  { id: 'brand', label: 'Marca', fields: ['accent', 'theme', 'file'] },
  { id: 'event', label: 'Evento', fields: ['event', 'timeZone'] },
  { id: 'pack', label: 'Retos', fields: ['pack'] },
  { id: 'account', label: 'Cuenta', fields: ['account'] },
] as const;

const day = 86_400_000;
const fallbackZone = 'America/La_Paz';

/** El evento empieza dentro de una semana, de nueve a seis, hasta que la persona elija otra fecha. */
function defaultDates(now: string, timeZone: string) {
  const date = toLocalInput(new Date(Date.parse(now) + 7 * day), timeZone).slice(0, 10);
  return { startsAt: `${date}T09:00`, endsAt: `${date}T18:00` };
}

export function CreateWizard(props: {
  /** Dominio de la plataforma: la página queda en `<dirección>.<dominio>`. */
  domain: string;
  protocol: string;
  packItems: PackItem[];
  /** Nombre de quien ya tiene la sesión abierta. */
  userName: string | null;
  now: string;
}) {
  const { domain, protocol, packItems, userName, now } = props;
  const [values, setValues] = useState<WizardValues>(() => ({
    kind: 'school',
    name: '',
    slug: '',
    accent: 'violet',
    theme: 'dark',
    eventName: '',
    ...defaultDates(now, fallbackZone),
    timeZone: fallbackZone,
    mode: 'teams',
    registration: 'code',
    divisions: '',
    pack: 'starter',
    personName: '',
    email: '',
    password: '',
  }));
  const [step, setStep] = useState(0);
  const [reached, setReached] = useState(0);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [logo, setLogo] = useState<{ file: File; url: string } | null>(null);
  const [created, setCreated] = useState<{ slug: string; logoError: string } | null>(null);
  const ownSlug = useRef(false);
  const heading = useRef<HTMLElement>(null);

  const visibleSteps = userName ? steps.slice(0, -1) : steps;
  const current = visibleSteps[step]!;
  const isLast = step === visibleSteps.length - 1;

  // La zona del navegador solo se conoce en el navegador: el servidor dibuja la página con otra.
  useEffect(() => {
    const { timeZone } = Intl.DateTimeFormat().resolvedOptions();
    if (timeZone) setValues((old) => ({ ...old, timeZone, ...defaultDates(now, timeZone) }));
  }, [now]);
  useEffect(() => () => URL.revokeObjectURL(logo?.url ?? ''), [logo]);

  const change: Change = (changes) => {
    if (changes.slug !== undefined) ownSlug.current = changes.slug !== '';
    setValues((old) => ({
      ...old,
      ...changes,
      // La dirección sigue al nombre hasta que la persona escribe la suya.
      ...(changes.name !== undefined && !ownSlug.current && { slug: slugify(changes.name) }),
    }));
    setErrors({});
  };

  const input = useMemo(() => toInput(values, userName === null), [values, userName]);
  const problems = () => formErrors(createOrganizationSchema, input);
  const goTo = (next: number) => {
    setStep(next);
    setReached((value) => Math.max(value, next));
    heading.current?.focus();
  };
  /** Muestra los errores y va al primer paso que tenga uno. */
  const show = (fields: Record<string, string>) => {
    setErrors(fields);
    const target = visibleSteps.findIndex((item) => Object.keys(fields).some((name) => belongs(name, item)));
    if (target >= 0 && target !== step) goTo(target);
  };

  const create = useSubmit(async () => {
    const { slug } = await api.post<{ slug: string }>('/organizations', input).catch((failure) => {
      if (failure instanceof ApiError) show(failure.fields);
      throw failure;
    });
    let logoError = '';
    if (logo) {
      const form = new FormData();
      form.append('file', logo.file);
      // La página ya existe: si el logotipo falla, se puede volver a subir desde la administración.
      await api.post(`/o/${slug}/admin/logo`, form).catch((failure) => {
        logoError = failure instanceof ApiError ? failure.message : 'No se pudo subir el logotipo.';
      });
    }
    setCreated({ slug, logoError });
  });

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const found = problems();
    const relevant = isLast ? found : fieldsOf(found, current);
    if (Object.keys(relevant).length > 0) return show(relevant);
    if (!isLast) return goTo(step + 1);
    await create.run();
  };

  const pickLogo = (file: File) => {
    const problem = logoProblem(file);
    if (problem) return setErrors({ file: problem });
    setErrors({});
    setLogo({ file, url: URL.createObjectURL(file) });
  };

  const stepProps = { values, change, errors };
  const address = `${values.slug || 'tu-pagina'}.${domain}`;
  const unplaced =
    create.error &&
    !Object.keys(create.error.fields).some((name) => visibleSteps.some((item) => belongs(name, item)));

  return (
    <div className="relative overflow-hidden">
      <Sky className="h-105" />
      <div className="wrap relative flex flex-wrap items-start gap-x-10 gap-y-8.5 pt-9 pb-14">
        <div className="w-full min-w-0 lg:max-w-[520px] lg:flex-1 lg:basis-100">
          <h1 className="display text-[34px] leading-[1.08] sm:text-[44px]">Crea tu página de retos CTF</h1>
          {created ? (
            <PageReady
              name={values.name}
              eventName={values.eventName}
              needsCode={values.registration === 'code'}
              slug={created.slug}
              logoError={created.logoError}
              url={`${protocol}://${created.slug}.${domain}`}
            />
          ) : (
            <>
              <Progress
                labels={visibleSteps.map((item) => item.label)}
                step={step}
                reached={reached}
                onPick={(next) => {
                  const found = fieldsOf(problems(), current);
                  if (next > step && Object.keys(found).length > 0) show(found);
                  else goTo(next);
                }}
              />
              <form
                onSubmit={submit}
                noValidate
                className="rounded-[18px] border border-line bg-panel p-5 sm:p-6.5"
              >
                <section
                  ref={heading}
                  tabIndex={-1}
                  aria-label={`Paso ${step + 1} de ${visibleSteps.length}: ${current.label}`}
                  className="flex flex-col gap-5.5"
                >
                  {unplaced && <Notice tone="bad">{create.error!.message}</Notice>}
                  {current.id === 'organization' && <OrganizationStep {...stepProps} domain={domain} />}
                  {current.id === 'brand' && (
                    <BrandStep {...stepProps} logoName={logo?.file.name ?? null} onLogo={pickLogo} />
                  )}
                  {current.id === 'event' && <EventStep {...stepProps} />}
                  {current.id === 'pack' && <PackStep {...stepProps} items={packItems} />}
                  {current.id === 'account' && <AccountStep {...stepProps} />}
                  {isLast && userName && (
                    <p className="text-muted">La página quedará en tu cuenta, {userName}.</p>
                  )}
                </section>
                <div className="mt-6 flex justify-between gap-2.5">
                  <Button disabled={step === 0 || create.pending} onClick={() => goTo(step - 1)}>
                    Atrás
                  </Button>
                  <Button type="submit" look="primary" pending={create.pending}>
                    {isLast ? (create.pending ? 'Creando la página…' : 'Crear página') : 'Continuar'}
                  </Button>
                </div>
              </form>
            </>
          )}
        </div>
        <BoardPreview
          brand={{ ...values, logoUrl: logo?.url ?? null }}
          address={address}
          challenges={values.pack === 'starter' ? packItems : none}
          now={now}
          className="w-full lg:flex-[999] lg:basis-130"
        />
      </div>
    </div>
  );
}
const none: PackItem[] = [];

type Step = (typeof steps)[number];
const belongs = (field: string, step: Step) =>
  step.fields.some((name) => field === name || field.startsWith(`${name}.`));
const fieldsOf = (errors: Record<string, string>, step: Step) =>
  Object.fromEntries(Object.entries(errors).filter(([field]) => belongs(field, step)));

function toInput(values: WizardValues, withAccount: boolean): CreateOrganizationInput {
  const { timeZone } = values;
  return {
    kind: values.kind,
    name: values.name,
    slug: values.slug,
    accent: values.accent,
    theme: values.theme,
    timeZone,
    pack: values.pack,
    event: {
      name: values.eventName,
      startsAt: fromLocalInput(values.startsAt, timeZone),
      endsAt: fromLocalInput(values.endsAt, timeZone),
      mode: values.mode,
      registration: values.registration,
      divisions: values.divisions
        .split(',')
        .map((name) => name.trim())
        .filter(Boolean),
    },
    ...(withAccount && {
      account: { name: values.personName, email: values.email, password: values.password },
    }),
  };
}

/** Los pasos, dibujados como estrellas que se van uniendo. */
function Progress(props: {
  labels: string[];
  step: number;
  reached: number;
  onPick: (step: number) => void;
}) {
  const { labels, step, reached, onPick } = props;
  return (
    <ol
      className="mt-7 mb-6 grid"
      style={{ gridTemplateColumns: `repeat(${labels.length}, minmax(0, 1fr))` }}
    >
      {labels.map((label, index) => (
        <li key={label} className="relative">
          {index < labels.length - 1 && (
            <span
              aria-hidden
              className={
                index < reached
                  ? 'absolute top-[21px] left-1/2 w-full border-accent border-t-[1.8px]'
                  : 'absolute top-[21px] left-1/2 w-full border-field border-t-[1.8px] border-dashed'
              }
            />
          )}
          <button
            type="button"
            aria-current={index === step ? 'step' : undefined}
            disabled={index > reached}
            onClick={() => onPick(index)}
            className="group relative flex min-h-18 w-full flex-col items-center text-muted text-note aria-[current=step]:font-bold aria-[current=step]:text-ink"
          >
            <span aria-hidden className="relative h-10.5 w-full">
              <span
                className="star"
                data-lit={index <= reached || undefined}
                data-current={index === step || undefined}
                style={{ left: '50%', top: '50%' }}
              />
            </span>
            {/* En un celular no caben todos los nombres: se ve el del paso actual. */}
            <span className="whitespace-nowrap max-sm:sr-only max-sm:group-aria-[current=step]:not-sr-only">
              {label}
            </span>
          </button>
        </li>
      ))}
    </ol>
  );
}
