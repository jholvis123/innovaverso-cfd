'use client';

import {
  type CustomField,
  type CustomFields,
  type CustomFieldsInput,
  customFieldsSchema,
  FIELD_KINDS,
  type FieldKind,
  type FieldValues,
  fieldKindLabels,
  formErrors,
  type OrgProfile,
} from '@innovaverso/contracts';
import { ArrowDown, ArrowUp } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { type FormEvent, type MouseEvent, useRef, useState } from 'react';
import { FieldInputs } from '@/components/fields/field-inputs';
import { useOrg, useOrgPath } from '@/components/org-context';
import { Button, IconButton } from '@/components/ui/button';
import { ConfirmButton } from '@/components/ui/dialog';
import { Checkbox, Field, FieldError, Input, Select, Textarea } from '@/components/ui/field';
import { Empty } from '@/components/ui/notice';
import { Panel, PanelTitle } from '@/components/ui/panel';
import { useToast } from '@/components/ui/toast';
import { ApiError, api } from '@/lib/api';
import { useDraft, useFieldErrors } from '@/lib/use-draft';
import { useSubmit } from '@/lib/use-submit';
import { ActionBar } from './action-bar';

type Owner = keyof CustomFields;

/** Un dato mientras se escribe: las opciones van en un solo texto, una por línea. */
interface Draft extends Omit<CustomField, 'id' | 'options'> {
  key: string;
  /** Sin él, todavía no se guardó. */
  id?: string;
  options: string;
}
type Values = Record<Owner, Draft[]>;

const toDraft = ({ options, ...field }: CustomField): Draft => ({
  ...field,
  key: field.id,
  options: options.join('\n'),
});
const toValues = ({ person, team }: CustomFields): Values => ({
  person: person.map(toDraft),
  team: team.map(toDraft),
});
const optionsOf = ({ kind, options }: Draft) =>
  kind === 'choice'
    ? options
        .split('\n')
        .map((option) => option.trim())
        .filter(Boolean)
    : [];
const toList = (drafts: Draft[]) =>
  drafts.map(({ key: _, ...draft }) => ({ ...draft, options: optionsOf(draft as Draft) }));
const toInput = ({ person, team }: Values): CustomFieldsInput => ({
  person: toList(person),
  team: toList(team),
});

/** Los datos que se piden al inscribirse, además del nombre. */
export function FieldsForm() {
  const { event, fields } = useOrg();
  const path = useOrgPath();
  const router = useRouter();
  const toast = useToast();
  const { values, unsaved, change, markSaved, discard } = useDraft<Values>(() => toValues(fields));
  const form = useRef<HTMLFormElement>(null);
  const [errors, setErrors] = useFieldErrors(form);
  const save = useSubmit(async (input: CustomFieldsInput) => {
    try {
      await api.put(`${path}/admin/fields`, input);
    } catch (failure) {
      if (failure instanceof ApiError) setErrors(failure.fields);
      throw failure;
    }
    // Se vuelve a leer: los datos nuevos ya tienen su identificador.
    markSaved(toValues((await api.get<OrgProfile>(path)).fields));
    toast('Formulario guardado');
    router.refresh();
  });
  const submit = (submitted: FormEvent) => {
    submitted.preventDefault();
    const input = toInput(values);
    const found = formErrors(customFieldsSchema, input);
    save.clear();
    setErrors(found);
    if (Object.keys(found).length === 0) save.run(input);
  };
  const problem =
    save.error?.message ??
    (Object.keys(errors).length > 0 ? 'No se guardó: revisa los datos marcados.' : undefined);
  const list = (owner: Owner) => ({
    drafts: values[owner],
    errors: ofOwner(errors, owner),
    onChange: (drafts: Draft[]) => {
      change({ [owner]: drafts });
      setErrors({});
    },
  });
  return (
    <form ref={form} onSubmit={submit} noValidate>
      <div className="grid items-start gap-5 xl:grid-cols-[1.5fr_1fr]">
        <div className="flex min-w-0 flex-col gap-5">
          <FieldList
            {...list('person')}
            title="De cada persona"
            intro="Se piden al inscribirse. Quien ya está inscrito completa los obligatorios antes de ver los retos."
            empty="Por ahora solo se pide el nombre, y el correo o un usuario para entrar."
          />
          {(event.mode === 'teams' || values.team.length > 0) && (
            <FieldList
              {...list('team')}
              title="De cada equipo"
              intro="Se piden al crear el equipo y los completa quien lo encabeza."
              empty="Por ahora solo se pide el nombre del equipo."
            />
          )}
        </div>
        <Preview person={values.person} team={event.mode === 'teams' ? values.team : []} />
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

/** `person.0.label` → `0.label`. Los de toda la lista quedan con la clave vacía. */
const ofOwner = (errors: Record<string, string>, owner: Owner): Record<string, string> =>
  Object.fromEntries(
    Object.entries(errors)
      .filter(([name]) => name.split('.')[0] === owner)
      .map(([name, message]) => [name.split('.').slice(1).join('.'), message]),
  );

const newDraft = (): Draft => ({
  key: crypto.randomUUID(),
  label: '',
  hint: '',
  kind: 'text',
  options: '',
  required: true,
  editable: true,
  public: false,
});

function FieldList(props: {
  title: string;
  intro: string;
  empty: string;
  drafts: Draft[];
  errors: Record<string, string>;
  onChange: (drafts: Draft[]) => void;
}) {
  const { title, intro, empty, drafts, errors, onChange } = props;
  const list = useRef<HTMLDivElement>(null);
  const move = (index: number, by: -1 | 1) => (click: MouseEvent<HTMLButtonElement>) => {
    const button = click.currentTarget;
    const next = [...drafts];
    const [draft] = next.splice(index, 1);
    next.splice(index + by, 0, draft!);
    onChange(next);
    // Al cambiar de sitio, la ficha pierde el foco: se devuelve al mismo botón.
    requestAnimationFrame(() => button.focus());
  };
  return (
    <Panel>
      <PanelTitle>{title}</PanelTitle>
      <p className="mt-1.5 text-muted">{intro}</p>
      {drafts.length === 0 ? (
        <Empty className="mt-4 p-5">{empty}</Empty>
      ) : (
        <div ref={list} className="mt-4 flex flex-col gap-3.5">
          {drafts.map((draft, index) => (
            <FieldCard
              key={draft.key}
              draft={draft}
              index={index}
              errors={errors}
              onChange={(changes) =>
                onChange(drafts.map((item) => (item.key === draft.key ? { ...item, ...changes } : item)))
              }
              onRemove={() => onChange(drafts.filter((item) => item.key !== draft.key))}
              onUp={index > 0 ? move(index, -1) : undefined}
              onDown={index < drafts.length - 1 ? move(index, 1) : undefined}
            />
          ))}
        </div>
      )}
      <FieldError>{errors['']}</FieldError>
      {drafts.length < 15 && (
        <Button
          size="sm"
          className="mt-4"
          onClick={() => {
            onChange([...drafts, newDraft()]);
            // El campo nuevo existe después de dibujar.
            requestAnimationFrame(() =>
              [...(list.current?.querySelectorAll<HTMLInputElement>('[data-name]') ?? [])].at(-1)?.focus(),
            );
          }}
        >
          Añadir un dato
        </Button>
      )}
    </Panel>
  );
}

function FieldCard(props: {
  draft: Draft;
  index: number;
  errors: Record<string, string>;
  onChange: (changes: Partial<Draft>) => void;
  onRemove: () => void;
  onUp: ((click: MouseEvent<HTMLButtonElement>) => void) | undefined;
  onDown: ((click: MouseEvent<HTMLButtonElement>) => void) | undefined;
}) {
  const { draft, index, errors, onChange, onRemove, onUp, onDown } = props;
  const name = draft.label.trim() || `el dato ${index + 1}`;
  const wrongOption = Object.keys(errors).find((key) => key.startsWith(`${index}.options`));
  return (
    <fieldset className="min-w-0 rounded-[14px] border border-line p-4 sm:p-5">
      <legend className="sr-only">Dato {index + 1}</legend>
      <div className="flex items-center justify-between gap-3">
        <span className="font-semibold text-muted">Dato {index + 1}</span>
        <span className="flex items-center gap-1.5">
          <IconButton label={`Subir ${name}`} disabled={!onUp} onClick={onUp}>
            <ArrowUp aria-hidden className="size-4.5" />
          </IconButton>
          <IconButton label={`Bajar ${name}`} disabled={!onDown} onClick={onDown}>
            <ArrowDown aria-hidden className="size-4.5" />
          </IconButton>
          {draft.id ? (
            <ConfirmButton
              look="link"
              className="px-2.5"
              title={`¿Quitar «${name}»?`}
              description="Al guardar, se borra también lo que ya contestó cada quien. No se puede deshacer."
              confirm="Quitar"
              onConfirm={async () => onRemove()}
            >
              Quitar
            </ConfirmButton>
          ) : (
            <Button look="link" size="sm" className="px-2.5" aria-label={`Quitar ${name}`} onClick={onRemove}>
              Quitar
            </Button>
          )}
        </span>
      </div>
      <div className="mt-2.5 grid gap-x-4 gap-y-4 sm:grid-cols-[minmax(0,1fr)_225px]">
        <Field label="Qué se pide" error={errors[`${index}.label`]}>
          <Input
            data-name
            placeholder="Curso, código de estudiante, área…"
            value={draft.label}
            onChange={(input) => onChange({ label: input.target.value })}
          />
        </Field>
        <Field
          label="Cómo se contesta"
          hint={draft.id ? 'Para cambiarlo, quítalo y crea otro.' : undefined}
          error={errors[`${index}.kind`]}
        >
          <Select
            value={draft.kind}
            disabled={draft.id !== undefined}
            onChange={(input) => onChange({ kind: input.target.value as FieldKind })}
          >
            {FIELD_KINDS.map((kind) => (
              <option key={kind} value={kind}>
                {fieldKindLabels[kind]}
              </option>
            ))}
          </Select>
        </Field>
        {draft.kind === 'choice' && (
          <Field
            label="Opciones, una por línea"
            hint={draft.id ? 'Si quitas una, quien la tenía elegida tendrá que elegir otra.' : undefined}
            error={wrongOption && errors[wrongOption]}
            className="sm:col-span-2"
          >
            <Textarea
              rows={4}
              placeholder={'Cuarto A\nCuarto B\nQuinto A'}
              value={draft.options}
              onChange={(input) => onChange({ options: input.target.value })}
            />
          </Field>
        )}
        <Field label="Ayuda (opcional)" error={errors[`${index}.hint`]} className="sm:col-span-2">
          <Input
            placeholder="Está en tu credencial"
            value={draft.hint}
            onChange={(input) => onChange({ hint: input.target.value })}
          />
        </Field>
      </div>
      <div className="mt-2 flex flex-wrap gap-x-6">
        <Checkbox checked={draft.required} onChange={(input) => onChange({ required: input.target.checked })}>
          {draft.kind === 'check' ? 'Hay que marcarla para seguir' : 'Obligatorio'}
        </Checkbox>
        <Checkbox checked={draft.editable} onChange={(input) => onChange({ editable: input.target.checked })}>
          Se puede cambiar después
        </Checkbox>
        <Checkbox checked={draft.public} onChange={(input) => onChange({ public: input.target.checked })}>
          Lo ven los demás participantes
        </Checkbox>
      </div>
    </fieldset>
  );
}

/** Los mismos campos que verá la persona, para probarlos. Nada de lo que se escribe aquí se guarda. */
function Preview({ person, team }: { person: Draft[]; team: Draft[] }) {
  const [values, setValues] = useState<FieldValues>({});
  const groups = [
    { title: 'Al inscribirse', drafts: person },
    { title: 'Al crear un equipo', drafts: team },
  ].filter(({ drafts }) => drafts.length > 0);
  if (groups.length === 0) return null;
  return (
    <Panel aria-label="Vista previa" className="xl:sticky xl:top-6">
      <PanelTitle>Así se verá</PanelTitle>
      <p className="mt-1.5 text-muted">Pruébalo: lo que escribas aquí no se guarda.</p>
      {groups.map(({ title, drafts }) => (
        <div key={title} className="mt-5 flex flex-col gap-5">
          <h3 className="font-semibold text-muted">{title}</h3>
          <FieldInputs
            fields={drafts.map((draft) => ({
              ...draft,
              id: draft.key,
              label: draft.label.trim() || 'Sin nombre',
              options: [...new Set(optionsOf(draft))],
            }))}
            values={values}
            onChange={setValues}
            errors={{}}
          />
        </div>
      ))}
    </Panel>
  );
}
