import { X } from 'lucide-react';
import { Button, IconButton } from '@/components/ui/button';
import { Checkbox, Field, FieldError, Input, Textarea } from '@/components/ui/field';
import type { SectionProps } from './challenge-kind';
import { type HintValues, newHint } from './challenge-values';
import { MoveButtons, moved } from './move-buttons';

export function Hints({ values, change, errors }: SectionProps) {
  const { hints, hintsInOrder } = values;
  const update = (key: number, changes: Partial<HintValues>) =>
    change({ hints: hints.map((hint) => (hint.key === key ? { ...hint, ...changes } : hint)) });
  return (
    <fieldset className="min-w-0">
      <legend className="mb-2 font-bold">Pistas</legend>
      {hints.length === 0 && (
        <p className="mb-3 text-muted">
          Ayudan a quien se queda sin ideas. Cada equipo decide si gasta puntos en abrirlas.
        </p>
      )}
      <div className="flex flex-col gap-3.5">
        {hints.map((hint, index) => (
          <fieldset key={hint.key} className="min-w-0 rounded-xl border border-line p-4">
            <legend className="sr-only">Pista {index + 1}</legend>
            <div className="flex items-center justify-between gap-3">
              <span aria-hidden className="font-semibold text-muted">
                Pista {index + 1}
              </span>
              <span className="flex gap-1.5">
                {hints.length > 1 && (
                  <MoveButtons
                    name={`la pista ${index + 1}`}
                    index={index}
                    total={hints.length}
                    onMove={(to) => change({ hints: moved(hints, index, to) })}
                  />
                )}
                <IconButton
                  label={`Quitar la pista ${index + 1}`}
                  onClick={() => change({ hints: hints.filter((item) => item.key !== hint.key) })}
                >
                  <X aria-hidden className="size-4.5" />
                </IconButton>
              </span>
            </div>
            <div className="mt-2 grid gap-x-3 gap-y-3 sm:grid-cols-[minmax(0,1fr)_110px]">
              <Field
                small
                label="Qué dice"
                className="sm:col-span-2"
                error={errors[`hints.${index}.content`]}
              >
                <Textarea
                  rows={2}
                  value={hint.content}
                  onChange={(event) => update(hint.key, { content: event.target.value })}
                />
              </Field>
              <Field small label="Título (opcional)" error={errors[`hints.${index}.title`]}>
                <Input
                  value={hint.title}
                  placeholder="Se lee antes de abrirla"
                  onChange={(event) => update(hint.key, { title: event.target.value })}
                />
              </Field>
              <Field small label="Cuesta" error={errors[`hints.${index}.cost`]}>
                <Input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  step={5}
                  value={hint.cost}
                  onChange={(event) => update(hint.key, { cost: event.target.value })}
                />
              </Field>
            </div>
          </fieldset>
        ))}
      </div>
      <FieldError>{errors.hints}</FieldError>
      {hints.length > 1 && (
        <Checkbox
          className="mt-2"
          checked={hintsInOrder}
          onChange={(event) => change({ hintsInOrder: event.target.checked })}
        >
          Se abren en orden: antes de cada una hay que abrir la anterior
        </Checkbox>
      )}
      {hints.length < 10 && (
        <Button size="sm" className="mt-3" onClick={() => change({ hints: [...hints, newHint()] })}>
          Añadir una pista
        </Button>
      )}
    </fieldset>
  );
}
