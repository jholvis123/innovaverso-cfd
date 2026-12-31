'use client';

import {
  difficultyLabels,
  eventModeLabels,
  ORG_KINDS,
  type OrgKind,
  orgKindLabels,
  type PackItem,
  registrationDescriptions,
  registrationLabels,
  type SlugAvailability,
} from '@innovaverso/contracts';
import { useEffect, useState } from 'react';
import { AccentChoices, LogoInput, ThemeChoices } from '@/components/brand/brand-fields';
import { Button } from '@/components/ui/button';
import { Choices, Field, Input } from '@/components/ui/field';
import { PasswordInput } from '@/components/ui/password-input';
import { ZoneSelect } from '@/components/ui/zone-select';
import { api } from '@/lib/api';
import type { Change, WizardValues } from './create-wizard';

interface StepProps {
  values: WizardValues;
  change: Change;
  errors: Record<string, string>;
}

/** Cómo se suele repartir a la gente en cada tipo de organización. */
const divisionExamples: Record<OrgKind, { label: string; example: string }> = {
  company: { label: 'Áreas', example: 'Sistemas, Ventas, Operaciones' },
  institute: { label: 'Carreras', example: 'Redes, Programación, Electrónica' },
  school: { label: 'Cursos', example: '4.º de secundaria, 5.º de secundaria' },
  university: { label: 'Facultades', example: 'Ingeniería, Economía, Derecho' },
};

export function OrganizationStep({ values, change, errors, domain }: StepProps & { domain: string }) {
  return (
    <>
      <Choices
        legend="¿Qué tipo de organización eres?"
        value={values.kind}
        onChange={(kind) => change({ kind })}
        options={ORG_KINDS.map((kind) => ({ value: kind, label: orgKindLabels[kind] }))}
      />
      <Field label="Nombre" error={errors.name}>
        <Input
          value={values.name}
          onChange={(event) => change({ name: event.target.value })}
          autoComplete="organization"
        />
      </Field>
      <SlugField
        value={values.slug}
        error={errors.slug}
        domain={domain}
        onChange={(slug) => change({ slug })}
      />
    </>
  );
}

function SlugField(props: {
  value: string;
  error: string | undefined;
  domain: string;
  onChange: (slug: string) => void;
}) {
  const { value, error, domain, onChange } = props;
  const [status, setStatus] = useState<{ slug: string; result: SlugAvailability } | null>(null);
  useEffect(() => {
    if (!value) return;
    let stale = false;
    const timer = setTimeout(async () => {
      // Si falla no pasa nada: la API lo vuelve a comprobar al crear la página.
      const result = await api.get<SlugAvailability>(`/slugs/${encodeURIComponent(value)}`).catch(() => null);
      if (!stale && result) setStatus({ slug: value, result });
    }, 350);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [value]);

  const result = status?.slug === value ? status.result : null;
  return (
    <div>
      <Field
        label="Dirección de tu página"
        error={error ?? (result && !result.available ? (result.reason ?? undefined) : undefined)}
        hint={
          result?.available ? (
            <span className="font-semibold text-good">Está libre.</span>
          ) : (
            'Será el enlace que compartas. No se puede cambiar después.'
          )
        }
      >
        <span className="flex items-center gap-2">
          <Input
            value={value}
            onChange={(event) => onChange(event.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''))}
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
          />
          <span className="whitespace-nowrap text-muted">.{domain}</span>
        </span>
      </Field>
      {result?.suggestion && (
        <Button look="link" size="sm" onClick={() => onChange(result.suggestion!)}>
          Usar «{result.suggestion}»
        </Button>
      )}
    </div>
  );
}

export function BrandStep(props: StepProps & { logoName: string | null; onLogo: (file: File) => void }) {
  const { values, change, errors, logoName, onLogo } = props;
  return (
    <>
      <AccentChoices value={values.accent} onChange={(accent) => change({ accent })} />
      <LogoInput fileName={logoName} onPick={onLogo} error={errors.file} />
      <ThemeChoices value={values.theme} onChange={(theme) => change({ theme })} />
    </>
  );
}

export function EventStep({ values, change, errors }: StepProps) {
  const { label, example } = divisionExamples[values.kind];
  return (
    <>
      <Field label="Nombre del evento" error={errors['event.name']}>
        <Input
          value={values.eventName}
          onChange={(event) => change({ eventName: event.target.value })}
          placeholder="Semana de la Ciberseguridad"
        />
      </Field>
      <div className="grid gap-x-3.5 gap-y-5.5 sm:grid-cols-2">
        <Field label="Empieza" error={errors['event.startsAt']}>
          <Input
            type="datetime-local"
            value={values.startsAt}
            onChange={(event) => change({ startsAt: event.target.value })}
          />
        </Field>
        <Field label="Termina" error={errors['event.endsAt']}>
          <Input
            type="datetime-local"
            value={values.endsAt}
            onChange={(event) => change({ endsAt: event.target.value })}
          />
        </Field>
      </div>
      <ZoneSelect value={values.timeZone} onChange={(timeZone) => change({ timeZone })} />
      <Choices
        legend="Se participa"
        value={values.mode}
        onChange={(mode) => change({ mode })}
        options={(['teams', 'individual'] as const).map((mode) => ({
          value: mode,
          label: eventModeLabels[mode],
        }))}
      />
      <Choices
        legend="Quién puede entrar"
        stacked
        value={values.registration}
        onChange={(registration) => change({ registration })}
        options={(['code', 'open', 'invite'] as const).map((registration) => ({
          value: registration,
          label: registrationLabels[registration],
          detail: registrationDescriptions[registration],
        }))}
      />
      <Field
        label={`${label} (opcional)`}
        hint="Sepáralos con comas. Cada uno tendrá su propia clasificación en el marcador."
        error={
          errors['event.divisions'] ??
          Object.entries(errors).find(([name]) => name.startsWith('event.divisions.'))?.[1]
        }
      >
        <Input
          value={values.divisions}
          onChange={(event) => change({ divisions: event.target.value })}
          placeholder={example}
        />
      </Field>
    </>
  );
}

export function PackStep({ values, change, items }: StepProps & { items: PackItem[] }) {
  const categories = [...new Set(items.map((item) => item.category))];
  return (
    <>
      <Choices
        legend="Tus primeros retos"
        stacked
        value={values.pack}
        onChange={(pack) => change({ pack })}
        options={[
          {
            value: 'starter',
            label: 'Paquete de inicio',
            detail: `${items.length} retos en ${categories.length} categorías, de fácil a difícil. Las respuestas son distintas para cada organización.`,
          },
          { value: 'empty', label: 'Empezar vacío', detail: 'Creas tus retos desde cero.' },
        ]}
      />
      {values.pack === 'starter' && (
        <details className="group">
          <summary className="min-h-11 content-center font-semibold underline decoration-field underline-offset-[5px]">
            Ver los {items.length} retos
          </summary>
          <dl className="mt-2 flex flex-col gap-3">
            {categories.map((category) => (
              <div key={category}>
                <dt className="font-bold">{category}</dt>
                <dd className="text-muted">
                  {items
                    .filter((item) => item.category === category)
                    .map((item) => `${item.name} (${difficultyLabels[item.difficulty].toLowerCase()})`)
                    .join(', ')}
                </dd>
              </div>
            ))}
          </dl>
        </details>
      )}
    </>
  );
}

export function AccountStep({ values, change, errors }: StepProps) {
  return (
    <>
      <p className="text-muted">Con esta cuenta vas a administrar la página.</p>
      <Field label="Tu nombre" error={errors['account.name']}>
        <Input
          value={values.personName}
          onChange={(event) => change({ personName: event.target.value })}
          autoComplete="name"
        />
      </Field>
      <Field label="Correo" error={errors['account.email']}>
        <Input
          type="email"
          value={values.email}
          onChange={(event) => change({ email: event.target.value })}
          autoComplete="username"
          spellCheck={false}
        />
      </Field>
      <Field label="Contraseña" hint="Al menos 10 caracteres." error={errors['account.password']}>
        <PasswordInput
          value={values.password}
          onChange={(event) => change({ password: event.target.value })}
          autoComplete="new-password"
        />
      </Field>
    </>
  );
}
