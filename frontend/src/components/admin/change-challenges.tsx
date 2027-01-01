'use client';

import {
  type ChallengeModule,
  type ChallengesUpdate,
  challengesUpdateSchema,
  DIFFICULTIES,
  type Difficulty,
  difficultyLabels,
  formErrors,
  plural,
} from '@innovaverso/contracts';
import { type FormEvent, useId, useState } from 'react';
import { useOrg, useOrgPath } from '@/components/org-context';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Field, Input, Select } from '@/components/ui/field';
import { api } from '@/lib/api';
import { toNumber } from '@/lib/number';
import { fromLocalInput, zoneName } from '@/lib/time';
import { useSubmit } from '@/lib/use-submit';
import { FormError } from './form-error';
import { moduleOptions } from './module-options';

const same = 'igual';
const empty = {
  category: '',
  difficulty: same as Difficulty | typeof same,
  points: '',
  moduleId: same,
  appears: same as typeof same | 'now' | 'at',
  publishAt: '',
};

/** Cambia lo mismo en varios retos. Lo que no se toca se queda como está. */
export function ChangeChallenges(props: {
  ids: string[];
  modules: ChallengeModule[];
  categories: string[];
  onChanged: () => void;
}) {
  const { ids, modules, categories, onChanged } = props;
  const { event, timeZone } = useOrg();
  const path = useOrgPath();
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [values, setValues] = useState(empty);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const change = (changes: Partial<typeof empty>) => {
    setValues((old) => ({ ...old, ...changes }));
    setErrors({});
  };
  const save = useSubmit(async (input: ChallengesUpdate) => {
    await api.patch(`${path}/admin/challenges`, input);
    close();
    onChanged();
  });
  const close = () => {
    setOpen(false);
    setValues(empty);
    setErrors({});
    save.clear();
  };
  const { category, difficulty, points, moduleId, appears, publishAt } = values;
  const input: ChallengesUpdate = {
    ids,
    ...(category.trim() && { category }),
    ...(difficulty !== same && { difficulty }),
    ...(points.trim() && { points: toNumber(points) }),
    ...(moduleId !== same && { moduleId: moduleId || null }),
    ...(appears !== same && {
      publishAt: appears === 'now' ? null : fromLocalInput(publishAt, timeZone),
    }),
  };
  const submit = (submitted: FormEvent) => {
    submitted.preventDefault();
    const found = formErrors(challengesUpdateSchema, input);
    setErrors(found);
    if (Object.keys(found).length === 0) save.run(input);
  };
  const shown = { ...errors, ...save.error?.fields };
  return (
    <>
      <Button size="sm" onClick={() => setOpen(true)}>
        Cambiar…
      </Button>
      <Dialog open={open} onClose={close} title={`Cambiar ${plural(ids.length, 'reto', 'retos')}`}>
        <form onSubmit={submit} noValidate className="flex flex-col gap-5">
          <p className="text-muted">Lo que dejes sin tocar se queda como está en cada reto.</p>
          <Field label="Categoría" error={shown.category}>
            <Input
              value={category}
              onChange={(field) => change({ category: field.target.value })}
              list={listId}
              placeholder="Sin cambios"
              autoComplete="off"
            />
          </Field>
          <datalist id={listId}>
            {categories.map((name) => (
              <option key={name} value={name} />
            ))}
          </datalist>
          <div className="grid gap-x-4 gap-y-5 sm:grid-cols-2">
            <Field label="Dificultad">
              <Select
                value={difficulty}
                onChange={(field) => change({ difficulty: field.target.value as Difficulty })}
              >
                <option value={same}>Sin cambios</option>
                {DIFFICULTIES.map((value) => (
                  <option key={value} value={value}>
                    {difficultyLabels[value]}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Puntos" error={shown.points}>
              <Input
                type="number"
                inputMode="numeric"
                min={0}
                step={10}
                value={points}
                placeholder="Sin cambios"
                onChange={(field) => change({ points: field.target.value })}
              />
            </Field>
          </div>
          {modules.length > 0 && (
            <Field label="Módulo" error={shown.moduleId}>
              <Select value={moduleId} onChange={(field) => change({ moduleId: field.target.value })}>
                <option value={same}>Sin cambios</option>
                {moduleOptions(modules, event.divisions).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </Select>
            </Field>
          )}
          <Field label="Cuándo aparecen">
            <Select
              value={appears}
              onChange={(field) => change({ appears: field.target.value as typeof appears })}
            >
              <option value={same}>Sin cambios</option>
              <option value="now">En cuanto se publiquen</option>
              <option value="at">A una hora elegida</option>
            </Select>
          </Field>
          {appears === 'at' && (
            <Field
              label="Aparecen el"
              hint={`Hora de ${zoneName(timeZone)}. Además, tienen que estar publicados.`}
              error={shown.publishAt}
            >
              <Input
                type="datetime-local"
                value={publishAt}
                onChange={(field) => change({ publishAt: field.target.value })}
                className="max-w-75"
              />
            </Field>
          )}
          <FormError error={save.error} shown={['category', 'points', 'moduleId', 'publishAt']} />
          <div className="flex flex-wrap justify-end gap-2.5">
            <Button onClick={close} disabled={save.pending}>
              Cancelar
            </Button>
            <Button
              type="submit"
              look="primary"
              pending={save.pending}
              disabled={Object.keys(input).length === 1}
            >
              Aplicar los cambios
            </Button>
          </div>
        </form>
      </Dialog>
    </>
  );
}
