'use client';

import {
  type AdminChallengeRow,
  type ChallengeModule,
  formErrors,
  hasRole,
  type ModulesInput,
  modulesSchema,
  plural,
} from '@innovaverso/contracts';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type FormEvent, useRef } from 'react';
import { useOrg, useOrgPath } from '@/components/org-context';
import { Button } from '@/components/ui/button';
import { ConfirmButton } from '@/components/ui/dialog';
import { Checkbox, Choices, Field, FieldError, Input } from '@/components/ui/field';
import { Empty } from '@/components/ui/notice';
import { Panel } from '@/components/ui/panel';
import { useToast } from '@/components/ui/toast';
import { ApiError, api } from '@/lib/api';
import { useDraft, useFieldErrors } from '@/lib/use-draft';
import { useSubmit } from '@/lib/use-submit';
import { ActionBar } from './action-bar';
import { AdminHeading } from './admin-heading';
import { MoveButtons, moved } from './move-buttons';

interface Draft extends Omit<ChallengeModule, 'id'> {
  key: string;
  /** Sin él, todavía no se guardó. */
  id?: string;
}

const toDrafts = (modules: ChallengeModule[]) => ({
  modules: modules.map((module): Draft => ({ ...module, key: module.id })),
});
const newDraft = (): Draft => ({
  key: crypto.randomUUID(),
  name: '',
  description: '',
  divisionIds: null,
});

/** Grupos de retos: una unidad, una semana o un tema. Cada uno puede ser solo para algunas divisiones. */
export function ModulesForm(props: {
  modules: ChallengeModule[];
  challenges: Pick<AdminChallengeRow, 'moduleId'>[];
}) {
  const { challenges } = props;
  const path = useOrgPath();
  const router = useRouter();
  const toast = useToast();
  const { values, unsaved, change, markSaved, discard } = useDraft(() => toDrafts(props.modules));
  const drafts = values.modules;
  const form = useRef<HTMLFormElement>(null);
  const [errors, setErrors] = useFieldErrors(form);
  const save = useSubmit(async (input: ModulesInput) => {
    try {
      await api.put(`${path}/admin/modules`, input);
    } catch (failure) {
      if (failure instanceof ApiError) setErrors(failure.fields);
      throw failure;
    }
    // Se vuelve a leer: los módulos nuevos ya tienen su identificador.
    markSaved(toDrafts(await api.get<ChallengeModule[]>(`${path}/admin/modules`)));
    toast('Módulos guardados');
    router.refresh();
  });
  const submit = (submitted: FormEvent) => {
    submitted.preventDefault();
    const input = { modules: drafts.map(({ key: _, ...module }) => module) };
    const found = formErrors(modulesSchema, input);
    save.clear();
    setErrors(found);
    if (Object.keys(found).length === 0) save.run(input);
  };
  const update = (next: Draft[]) => {
    change({ modules: next });
    setErrors({});
  };
  const add = () => {
    update([...drafts, newDraft()]);
    // El campo nuevo existe después de dibujar.
    requestAnimationFrame(() =>
      [...(form.current?.querySelectorAll<HTMLInputElement>('[data-name]') ?? [])].at(-1)?.focus(),
    );
  };
  const problem =
    save.error?.message ??
    (Object.keys(errors).length > 0 ? 'No se guardó: revisa los datos marcados.' : undefined);
  return (
    <>
      <AdminHeading
        back={{ href: '/admin/retos', label: 'Retos' }}
        title="Módulos"
        intro="Agrupan los retos por unidad, semana o tema. Cada reto elige el suyo al editarlo, o varios a la vez desde la lista."
      />
      <form ref={form} onSubmit={submit} noValidate>
        {drafts.length === 0 ? (
          <Empty
            action={
              <Button look="primary" onClick={add}>
                Crear un módulo
              </Button>
            }
          >
            Todavía no hay módulos: los participantes ven todos los retos juntos.
          </Empty>
        ) : (
          <div className="flex max-w-200 flex-col gap-4">
            {drafts.map((draft, index) => (
              <ModuleCard
                key={draft.key}
                draft={draft}
                index={index}
                total={drafts.length}
                challenges={challenges.filter(({ moduleId }) => draft.id && moduleId === draft.id).length}
                errors={errors}
                onChange={(changes) =>
                  update(drafts.map((item) => (item.key === draft.key ? { ...item, ...changes } : item)))
                }
                onMove={(to) => update(moved(drafts, index, to))}
                onRemove={() => update(drafts.filter((item) => item.key !== draft.key))}
              />
            ))}
            <FieldError>{errors.modules}</FieldError>
            {drafts.length < 40 && (
              <Button className="self-start" onClick={add}>
                Añadir otro módulo
              </Button>
            )}
          </div>
        )}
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
    </>
  );
}

function ModuleCard(props: {
  draft: Draft;
  index: number;
  total: number;
  /** Cuántos retos tiene. */
  challenges: number;
  errors: Record<string, string>;
  onChange: (changes: Partial<Draft>) => void;
  onMove: (to: number) => void;
  onRemove: () => void;
}) {
  const { draft, index, total, challenges, errors, onChange, onMove, onRemove } = props;
  const name = draft.name.trim() || `el módulo ${index + 1}`;
  const errorOf = (field: string) => errors[`modules.${index}.${field}`];
  return (
    <Panel>
      <fieldset className="min-w-0">
        <legend className="sr-only">Módulo {index + 1}</legend>
        <div className="flex items-center justify-between gap-3">
          <span className="text-muted">
            {challenges > 0 ? plural(challenges, 'reto', 'retos') : 'Sin retos todavía'}
          </span>
          <span className="flex items-center gap-1.5">
            <MoveButtons name={name} index={index} total={total} onMove={onMove} />
            {challenges > 0 ? (
              <ConfirmButton
                look="link"
                className="px-2.5"
                title={`¿Quitar «${name}»?`}
                description={`Al guardar, ${challenges === 1 ? 'su reto queda' : `sus ${challenges} retos quedan`} sin módulo y ${challenges === 1 ? 'lo' : 'los'} ve todo el mundo.`}
                confirm="Quitar"
                onConfirm={async () => onRemove()}
              >
                Quitar
              </ConfirmButton>
            ) : (
              <Button
                look="link"
                size="sm"
                className="px-2.5"
                aria-label={`Quitar ${name}`}
                onClick={onRemove}
              >
                Quitar
              </Button>
            )}
          </span>
        </div>
        <div className="mt-2.5 flex flex-col gap-5">
          <Field label="Nombre" error={errorOf('name')}>
            <Input
              data-name
              placeholder="Semana 1, Redes, Nivel inicial…"
              value={draft.name}
              onChange={(input) => onChange({ name: input.target.value })}
            />
          </Field>
          <Field
            label="Descripción (opcional)"
            hint="Se lee al elegir el módulo en la página de retos."
            error={errorOf('description')}
          >
            <Input
              value={draft.description}
              onChange={(input) => onChange({ description: input.target.value })}
            />
          </Field>
          <Audience draft={draft} error={errorOf('divisionIds')} onChange={onChange} />
        </div>
      </fieldset>
    </Panel>
  );
}

function Audience(props: {
  draft: Draft;
  error: string | undefined;
  onChange: (changes: Partial<Draft>) => void;
}) {
  const { draft, error, onChange } = props;
  const { event, viewer } = useOrg();
  const { divisionIds } = draft;
  if (event.divisions.length === 0 && !divisionIds)
    return (
      <p className="text-muted">
        Lo ve todo el mundo. Para que un módulo sea solo para algunos, primero hacen falta divisiones: cursos,
        áreas o niveles.{' '}
        {hasRole(viewer?.role, 'admin') && (
          <Link href="/admin/ajustes" className="underline decoration-field underline-offset-4">
            Crearlas en Ajustes
          </Link>
        )}
      </p>
    );
  const chosen = (divisionIds ?? []).filter((id) => event.divisions.some((division) => division.id === id));
  return (
    <div>
      <Choices
        legend="Quién lo ve"
        value={divisionIds ? 'some' : 'all'}
        onChange={(value) => onChange({ divisionIds: value === 'all' ? null : [] })}
        options={[
          { value: 'all', label: 'Todo el mundo' },
          { value: 'some', label: 'Solo algunas divisiones' },
        ]}
        error={error}
      />
      {divisionIds && (
        <fieldset className="mt-3 min-w-0 pl-1">
          <legend className="sr-only">Divisiones que lo ven</legend>
          <div className="flex flex-wrap gap-x-6">
            {event.divisions.map(({ id, name }) => (
              <Checkbox
                key={id}
                checked={chosen.includes(id)}
                onChange={(input) =>
                  onChange({
                    divisionIds: input.target.checked
                      ? [...chosen, id]
                      : chosen.filter((division) => division !== id),
                  })
                }
              >
                {name}
              </Checkbox>
            ))}
          </div>
          {chosen.length === 0 && (
            <p role="status" className="mt-1 font-semibold text-bad">
              Ahora no lo ve nadie: elige al menos una división.
            </p>
          )}
        </fieldset>
      )}
    </div>
  );
}
