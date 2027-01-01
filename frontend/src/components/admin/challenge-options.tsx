'use client';

import {
  type AdminChallengeRow,
  type ChallengeModule,
  findWebTemplate,
  normalizeText,
  plural,
  SOLUTION_TIMES,
  SOLVE_RULES,
  type SolutionTime,
  solutionTimeLabels,
  solveRuleLabels,
  webTemplateSolution,
} from '@innovaverso/contracts';
import { ChevronDown, Plus, X } from 'lucide-react';
import Link from 'next/link';
import { type ReactNode, useState } from 'react';
import { useOrg } from '@/components/org-context';
import { Button } from '@/components/ui/button';
import { Choices, Field, Input, Select, Textarea } from '@/components/ui/field';
import { toNumber } from '@/lib/number';
import { formatShort, fromLocalInput, zoneName } from '@/lib/time';
import type { SectionProps } from './challenge-kind';
import { answerInCopy, wordsOf } from './challenge-values';
import { moduleOptions } from './module-options';

export type OtherChallenge = Pick<AdminChallengeRow, 'id' | 'name' | 'category' | 'tags' | 'topics'>;

type OptionsProps = SectionProps & { others: OtherChallenge[]; modules: ChallengeModule[] };

/** Lo que la mayoría de los retos no necesita: cerrado, cada grupo dice cómo está. */
export function MoreOptions(props: OptionsProps) {
  return (
    <div className="-mb-3">
      <Solving {...props} />
      <Opening {...props} />
      <Afterwards {...props} />
      <Labels {...props} />
    </div>
  );
}

function Group(props: { title: string; state: string; invalid: boolean; children: ReactNode }) {
  const { title, state, invalid, children } = props;
  const [open, setOpen] = useState(false);
  return (
    <details
      open={open || invalid}
      onToggle={(event) => setOpen(event.currentTarget.open)}
      className="group/options border-line border-t"
    >
      <summary className="flex min-h-14 list-none items-center gap-3 py-2.5 [&::-webkit-details-marker]:hidden">
        <span className="min-w-0 flex-1">
          <span className="block font-bold">{title}</span>
          <span className="block text-muted text-note wrap-anywhere">{state}</span>
        </span>
        <ChevronDown
          aria-hidden
          className="size-5 flex-none text-muted transition-transform group-open/options:rotate-180"
        />
      </summary>
      <div className="flex flex-col gap-5 pt-1.5 pb-6">{children}</div>
    </details>
  );
}

const hasError = (errors: Record<string, string>, fields: string[]) =>
  Object.keys(errors).some((name) => fields.includes(name.split('.')[0]!));
const errorOf = (errors: Record<string, string>, field: string) =>
  Object.entries(errors).find(([name]) => name.split('.')[0] === field)?.[1];

function Solving({ values, change, errors }: OptionsProps) {
  const { event } = useOrg();
  const { solveRule, maxAttempts, answers } = values;
  const byTeams = event.mode === 'teams';
  const rules = SOLVE_RULES.filter(
    (rule) => rule === solveRule || rule === 'any' || (rule === 'all' ? !answerInCopy(values) : byTeams),
  );
  const attempts = toNumber(maxAttempts);
  return (
    <Group
      title="Reglas para resolverlo"
      state={`${solveRuleLabels[solveRule]}, ${
        attempts > 0 ? plural(attempts, 'intento', 'intentos') : 'sin límite de intentos'
      }`}
      invalid={hasError(errors, ['solveRule', 'maxAttempts'])}
    >
      {rules.length > 1 && (
        <Choices
          legend="Para darlo por resuelto"
          stacked
          value={solveRule}
          onChange={(rule) => change({ solveRule: rule })}
          options={rules.map((value) => ({ value, label: solveRuleLabels[value] }))}
          hint={
            solveRule === 'all' && answers.length < 2
              ? 'Por ahora solo hay una respuesta. Añade las demás arriba.'
              : solveRule === 'members'
                ? 'Los puntos llegan cuando responde la última persona del equipo.'
                : undefined
          }
        />
      )}
      <Field
        label={byTeams ? 'Intentos por equipo' : 'Intentos por persona'}
        hint={
          event.retryMinutes === null
            ? 'Vacío: sin límite. Aun así, nadie puede enviar respuestas sin parar.'
            : `Vacío: sin límite. Al gastarlos, hay que esperar ${plural(event.retryMinutes, 'minuto', 'minutos')} para volver a tenerlos.`
        }
        error={errors.maxAttempts}
      >
        <Input
          type="number"
          inputMode="numeric"
          min={1}
          value={maxAttempts}
          onChange={(input) => change({ maxAttempts: input.target.value })}
          className="max-w-40"
        />
      </Field>
    </Group>
  );
}

function Opening({ values, change, errors, others, modules }: OptionsProps) {
  const { event, timeZone } = useOrg();
  const { moduleId, publishAt, requires } = values;
  const date = publishAt ? fromLocalInput(publishAt, timeZone) : '';
  const module = modules.find(({ id }) => id === moduleId);
  const free = others.filter((item) => !requires.includes(item.id));
  const state = [
    module ? `En «${module.name}»` : 'Lo ve todo el mundo',
    date && `desde el ${formatShort(date, timeZone)}`,
    requires.length > 0 && `al resolver ${plural(requires.length, 'reto', 'retos')}`,
  ];
  return (
    <Group
      title="Quién lo ve y desde cuándo"
      state={state.filter(Boolean).join(', ')}
      invalid={hasError(errors, ['moduleId', 'publishAt', 'requires'])}
    >
      <Field
        label="Módulo"
        hint={
          <>
            Una unidad, una semana o un tema. Puede ser solo para algunas divisiones.{' '}
            <Link href="/admin/retos/modulos" className="underline decoration-field underline-offset-4">
              {modules.length > 0 ? 'Cambiar los módulos' : 'Crear el primero'}
            </Link>
          </>
        }
        error={errors.moduleId}
      >
        <Select
          value={moduleId}
          disabled={modules.length === 0}
          onChange={(input) => change({ moduleId: input.target.value })}
        >
          {moduleOptions(modules, event.divisions).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </Select>
      </Field>
      <Field
        label="Aparece el (opcional)"
        hint={
          date > event.endsAt
            ? 'El evento termina antes de esa hora.'
            : `Vacío: en cuanto lo publiques. Hora de ${zoneName(timeZone)}.`
        }
        error={errors.publishAt}
      >
        <Input
          type="datetime-local"
          value={publishAt}
          onChange={(input) => change({ publishAt: input.target.value })}
          className="max-w-75"
        />
      </Field>
      <Field
        label="Se abre al resolver"
        hint={requires.length === 0 ? 'Sin elegir ninguno, se abre desde el principio.' : undefined}
        error={errorOf(errors, 'requires')}
      >
        <Select
          value=""
          disabled={free.length === 0}
          onChange={(input) => change({ requires: [...requires, input.target.value] })}
        >
          <option value="">{requires.length === 0 ? 'Elegir otro reto' : 'Añadir otro más'}</option>
          <ChallengeOptions list={free} />
        </Select>
      </Field>
      {requires.length > 0 && (
        <ul className="-mt-2 flex flex-wrap gap-2">
          {requires.map((id) => {
            const name = others.find((item) => item.id === id)?.name ?? 'Un reto borrado';
            return (
              <li key={id} className="flex items-center rounded-full bg-soft pl-4 font-semibold">
                <span className="min-w-0 wrap-anywhere">{name}</span>
                <button
                  type="button"
                  aria-label={`Dejar de exigir ${name}`}
                  onClick={() => change({ requires: requires.filter((item) => item !== id) })}
                  className="grid size-11 flex-none place-items-center rounded-full hover:text-accent"
                >
                  <X aria-hidden className="size-4" />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </Group>
  );
}

const ChallengeOptions = ({ list }: { list: OtherChallenge[] }) =>
  list.map((item) => (
    <option key={item.id} value={item.id}>
      {item.name} ({item.category})
    </option>
  ));

const solutionState: Record<SolutionTime, string> = {
  never: 'solo la ve la organización',
  solved: 'la ve quien ya lo resolvió',
  ended: 'la ven todos al terminar el evento',
  always: 'la ven todos desde el principio',
};

function Afterwards({ values, change, errors, others }: OptionsProps) {
  const { kind, template, solution, solutionTime, nextId } = values;
  const written = solution.trim() !== '';
  const next = others.find(({ id }) => id === nextId);
  return (
    <Group
      title="Solución y reto siguiente"
      state={`${written ? `Con solución: ${solutionState[solutionTime]}` : 'Sin solución escrita'}${
        next ? `. Después, «${next.name}»` : ''
      }`}
      invalid={hasError(errors, ['solution', 'solutionTime', 'nextId'])}
    >
      <div>
        <Field
          label="Cómo se resuelve"
          hint="Para aprender después de intentarlo, o para quien te ayude a organizar. Puedes usar Markdown."
          error={errors.solution}
        >
          <Textarea
            rows={5}
            value={solution}
            onChange={(input) => change({ solution: input.target.value })}
          />
        </Field>
        {kind === 'template' && !written && (
          <Button
            size="sm"
            className="mt-2.5"
            onClick={() => change({ solution: webTemplateSolution(template) })}
          >
            Usar los pasos de «{findWebTemplate(template).name}»
          </Button>
        )}
      </div>
      {written && (
        <Choices
          legend="Quién puede leerla"
          stacked
          value={solutionTime}
          onChange={(time) => change({ solutionTime: time })}
          options={SOLUTION_TIMES.map((value) => ({ value, label: solutionTimeLabels[value] }))}
        />
      )}
      <Field
        label="Después de resolverlo, proponer"
        hint="Un botón lleva a ese reto. Sirve para armar un recorrido."
        error={errors.nextId}
      >
        <Select
          value={nextId}
          disabled={others.length === 0}
          onChange={(input) => change({ nextId: input.target.value })}
        >
          <option value="">Ninguno</option>
          <ChallengeOptions list={others} />
        </Select>
      </Field>
    </Group>
  );
}

function Labels({ values, change, errors, others }: OptionsProps) {
  const { tags, topics, credit } = values;
  const written = wordsOf(tags);
  return (
    <Group
      title="Etiquetas, temas y autoría"
      state={written.length > 0 ? written.join(', ') : 'Sin etiquetas'}
      invalid={hasError(errors, ['tags', 'topics', 'credit'])}
    >
      <Words
        label="Etiquetas"
        hint="Las ven los participantes y sirven para buscar. Sepáralas con comas."
        value={tags}
        used={others.flatMap((item) => item.tags)}
        error={errorOf(errors, 'tags')}
        onChange={(text) => change({ tags: text })}
      />
      <Words
        label="Temas que enseña"
        hint="Solo los ves tú: el informe dice qué dominan y qué les cuesta en cada uno. Sepáralos con comas."
        value={topics}
        used={others.flatMap((item) => item.topics)}
        error={errorOf(errors, 'topics')}
        onChange={(text) => change({ topics: text })}
      />
      <Field
        label="Autoría (opcional)"
        hint="Quién lo escribió o de dónde salió. Lo ven los participantes."
        error={errors.credit}
      >
        <Input value={credit} onChange={(input) => change({ credit: input.target.value })} />
      </Field>
    </Group>
  );
}

/** Palabras separadas por comas. Ofrece las que ya usan otros retos, para no escribirlas de dos maneras. */
function Words(props: {
  label: string;
  hint: string;
  value: string;
  used: string[];
  error: string | undefined;
  onChange: (text: string) => void;
}) {
  const { label, hint, value, used, error, onChange } = props;
  const written = wordsOf(value);
  const known = new Set(written.map(normalizeText));
  const offered = [...new Map(used.map((word) => [normalizeText(word), word]))]
    .filter(([key]) => !known.has(key))
    .slice(0, 12);
  return (
    <div>
      <Field label={label} hint={hint} error={error}>
        <Input value={value} autoComplete="off" onChange={(input) => onChange(input.target.value)} />
      </Field>
      {offered.length > 0 && (
        <ul aria-label={`${label} de otros retos`} className="mt-2.5 flex flex-wrap gap-2">
          {offered.map(([key, word]) => (
            <li key={key}>
              <button
                type="button"
                onClick={() => onChange([...written, word].join(', '))}
                className="flex min-h-11 items-center gap-1.5 rounded-full border border-line px-3.5 text-note hover:border-accent"
              >
                <Plus aria-hidden className="size-4" />
                {word}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
