'use client';

import {
  type AdminChallengeRow,
  type ChallengeFile,
  challengeKindLabels,
  challengeValue,
  DIFFICULTIES,
  type Difficulty,
  difficultyLabels,
  formatNumber,
  formatSize,
  SCORINGS,
  SUGGESTED_CATEGORIES,
  scoringLabels,
} from '@innovaverso/contracts';
import { Paperclip, X } from 'lucide-react';
import { useId, useState } from 'react';
import { useOrg } from '@/components/org-context';
import { Button, IconButton } from '@/components/ui/button';
import { Details } from '@/components/ui/details';
import { ConfirmButton } from '@/components/ui/dialog';
import { Checkbox, Choices, Field, FieldError, Input, Select, Textarea } from '@/components/ui/field';
import { FilePicker } from '@/components/ui/file-picker';
import { toNumber } from '@/lib/number';
import { useSubmit } from '@/lib/use-submit';
import { KindChoices, KindFields, type SectionProps } from './challenge-kind';
import { answerInCopy, type ChallengeValues, newAnswer, newHint } from './challenge-values';

export type OtherChallenge = Pick<AdminChallengeRow, 'id' | 'name' | 'category'>;

const pair = 'grid gap-x-4 gap-y-5 sm:grid-cols-2';

export function ChallengeForm(
  props: SectionProps & { others: OtherChallenge[]; isNew: boolean } & FilesProps,
) {
  const { values, change, errors, others, isNew, ...files } = props;
  const section = { values, change, errors };
  const categories = [...new Set([...others.map((item) => item.category), ...SUGGESTED_CATEGORIES])];
  const listId = useId();
  return (
    <>
      {isNew ? (
        <KindChoices {...section} />
      ) : (
        <Details summary={`Tipo de reto: ${challengeKindLabels[values.kind].toLowerCase()}`}>
          <KindChoices {...section} />
        </Details>
      )}
      <KindFields {...section} />
      <Field label="Nombre" error={errors.name}>
        <Input
          value={values.name}
          onChange={(event) => change({ name: event.target.value })}
          autoComplete="off"
        />
      </Field>
      <div className={pair}>
        <Field label="Categoría" error={errors.category}>
          <Input
            value={values.category}
            onChange={(event) => change({ category: event.target.value })}
            list={listId}
            placeholder="Elige o escribe una"
            autoComplete="off"
          />
        </Field>
        <datalist id={listId}>
          {categories.map((name) => (
            <option key={name} value={name} />
          ))}
        </datalist>
        <Field label="Dificultad">
          <Select
            value={values.difficulty}
            onChange={(event) => change({ difficulty: event.target.value as Difficulty })}
          >
            {DIFFICULTIES.map((value) => (
              <option key={value} value={value}>
                {difficultyLabels[value]}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <Field
        label="Enunciado"
        hint="Puedes usar Markdown: **negrita**, listas, enlaces y `código`."
        error={errors.description}
      >
        <Textarea
          rows={5}
          value={values.description}
          onChange={(event) => change({ description: event.target.value })}
        />
      </Field>
      {!answerInCopy(values) && (values.kind !== 'site' || values.site) && <Answers {...section} />}
      <Points {...section} />
      <Hints {...section} />
      <Files {...files} />
      <MoreOptions {...section} others={others} />
    </>
  );
}

function Answers({ values, change, errors }: SectionProps) {
  const { event } = useOrg();
  const { answers } = values;
  const update = (key: number, changes: Partial<(typeof answers)[number]>) =>
    change({ answers: answers.map((answer) => (answer.key === key ? { ...answer, ...changes } : answer)) });
  return (
    <div className="flex flex-col gap-4">
      {answers.map((answer, index) => (
        <div key={answer.key}>
          <Field
            label={index === 0 ? 'Respuesta correcta' : `También se acepta (${index + 1})`}
            error={errors[`answers.${index}.value`] ?? (index === 0 ? errors.answers : undefined)}
            hint={
              answer.kind === 'pattern'
                ? 'Expresión regular. Tiene que coincidir con la respuesta completa.'
                : undefined
            }
          >
            <span className="flex gap-2">
              <Input
                value={answer.value}
                onChange={(event) => update(answer.key, { value: event.target.value })}
                placeholder={answer.kind === 'pattern' ? 'flag\\{[a-z]+\\}' : `${event.answerPrefix}{...}`}
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                className="font-mono"
              />
              {answers.length > 1 && (
                <IconButton
                  label="Quitar esta respuesta"
                  className="size-12 rounded-[10px]"
                  onClick={() => change({ answers: answers.filter((item) => item.key !== answer.key) })}
                >
                  <X aria-hidden className="size-4.5" />
                </IconButton>
              )}
            </span>
          </Field>
          <div className="mt-1 flex flex-wrap gap-x-6">
            <Checkbox
              checked={answer.tolerant}
              onChange={(event) => update(answer.key, { tolerant: event.target.checked })}
            >
              Aceptarla aunque cambien tildes o mayúsculas
            </Checkbox>
            <Checkbox
              checked={answer.kind === 'pattern'}
              onChange={(event) => update(answer.key, { kind: event.target.checked ? 'pattern' : 'exact' })}
            >
              Es un patrón
            </Checkbox>
          </div>
        </div>
      ))}
      {answers.length < 20 && (
        <Button
          size="sm"
          className="self-start"
          onClick={() => change({ answers: [...answers, newAnswer()] })}
        >
          Añadir otra respuesta válida
        </Button>
      )}
    </div>
  );
}

function Points({ values, change, errors }: SectionProps) {
  const decreasing = values.scoring === 'decreasing';
  const number = (name: 'points' | 'minPoints' | 'decay', step = 10) => (
    <Input
      type="number"
      inputMode="numeric"
      min={0}
      step={step}
      value={values[name]}
      onChange={(event) => change({ [name]: event.target.value })}
    />
  );
  return (
    <div className="flex flex-col gap-4">
      <Choices
        legend="Puntos"
        value={values.scoring}
        onChange={(scoring) => change({ scoring })}
        options={SCORINGS.map((value) => ({ value, label: scoringLabels[value] }))}
      />
      <div className={decreasing ? 'grid gap-x-4 gap-y-5 sm:grid-cols-3' : pair}>
        <Field label={decreasing ? 'Empieza en' : 'Vale'} error={errors.points}>
          {number('points')}
        </Field>
        {decreasing && (
          <>
            <Field label="No baja de" error={errors.minPoints}>
              {number('minPoints')}
            </Field>
            <Field label="Aciertos para el mínimo" error={errors.decay}>
              {number('decay', 1)}
            </Field>
          </>
        )}
      </div>
      {decreasing && <Curve values={values} />}
    </div>
  );
}

/** Explica con números cómo bajan los puntos. */
function Curve({ values }: { values: ChallengeValues }) {
  const [points, minPoints, decay] = [values.points, values.minPoints, values.decay].map(toNumber) as [
    number,
    number,
    number,
  ];
  if (![points, minPoints, decay].every(Number.isInteger) || minPoints > points || decay < 2) return null;
  const middle = Math.ceil(decay / 2);
  const worth = (solves: number) =>
    formatNumber(challengeValue({ scoring: 'decreasing', points, minPoints, decay }, solves));
  return (
    <p className="text-muted">
      Con 1 acierto vale {worth(1)}
      {middle > 1 && middle < decay && `; con ${middle}, ${worth(middle)}`}; desde {formatNumber(decay)},{' '}
      {worth(decay)}. Todos los que lo resolvieron suman lo mismo.
    </p>
  );
}

function Hints({ values, change, errors }: SectionProps) {
  const { hints } = values;
  const update = (key: number, changes: Partial<(typeof hints)[number]>) =>
    change({ hints: hints.map((hint) => (hint.key === key ? { ...hint, ...changes } : hint)) });
  return (
    <fieldset className="min-w-0">
      <legend className="mb-2 font-bold">Pistas</legend>
      {hints.length === 0 && (
        <p className="mb-3 text-muted">
          Ayudan a quien se queda sin ideas. Cada equipo decide si gasta puntos en abrirlas.
        </p>
      )}
      <div className="flex flex-col gap-4">
        {hints.map((hint, index) => (
          <div key={hint.key} className="flex flex-wrap items-start gap-2.5">
            <Field
              small
              label={`Pista ${index + 1}`}
              className="flex-1 basis-65"
              error={errors[`hints.${index}.content`]}
            >
              <Textarea
                rows={2}
                value={hint.content}
                onChange={(event) => update(hint.key, { content: event.target.value })}
              />
            </Field>
            <div className="flex items-end gap-2">
              <Field small label="Cuesta" className="w-24" error={errors[`hints.${index}.cost`]}>
                <Input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  step={5}
                  value={hint.cost}
                  onChange={(event) => update(hint.key, { cost: event.target.value })}
                />
              </Field>
              <IconButton
                label={`Quitar la pista ${index + 1}`}
                className="size-12 rounded-[10px]"
                onClick={() => change({ hints: hints.filter((item) => item.key !== hint.key) })}
              >
                <X aria-hidden className="size-4.5" />
              </IconButton>
            </div>
          </div>
        ))}
      </div>
      <FieldError>{errors.hints}</FieldError>
      {hints.length < 10 && (
        <Button size="sm" className="mt-3" onClick={() => change({ hints: [...hints, newHint()] })}>
          Añadir una pista
        </Button>
      )}
    </fieldset>
  );
}

interface FilesProps {
  files: ChallengeFile[];
  waiting: File[];
  onAddFile: (file: File) => Promise<unknown>;
  onRemoveFile: (id: string) => Promise<unknown>;
  onRemoveWaiting: (file: File) => void;
}

const maxFiles = 10;
const maxFileSize = 100 * 1024 * 1024;

function Files({ files, waiting, onAddFile, onRemoveFile, onRemoveWaiting }: FilesProps) {
  const [problem, setProblem] = useState('');
  const add = useSubmit(onAddFile);
  const pick = (file: File) => {
    const tooBig = file.size > maxFileSize;
    setProblem(tooBig ? 'Ese archivo pesa más de 100 MB.' : '');
    if (!tooBig) add.run(file);
  };
  return (
    <div>
      <div className="mb-2 font-bold">Archivos para descargar</div>
      {files.length + waiting.length > 0 && (
        <ul className="mb-3 rounded-xl border border-line">
          {files.map((file) => (
            <FileRow key={file.id} name={file.name} size={file.size}>
              <ConfirmButton
                look="link"
                className="px-2"
                title={`¿Quitar «${file.name}»?`}
                description="Los participantes ya no podrán descargarlo."
                confirm="Quitar"
                onConfirm={() => onRemoveFile(file.id)}
              >
                Quitar
              </ConfirmButton>
            </FileRow>
          ))}
          {waiting.map((file) => (
            <FileRow key={`${file.name}-${file.lastModified}`} name={file.name} size={file.size}>
              <Button look="link" size="sm" className="px-2" onClick={() => onRemoveWaiting(file)}>
                Quitar
              </Button>
            </FileRow>
          ))}
        </ul>
      )}
      {files.length + waiting.length < maxFiles && (
        <FilePicker
          icon={<Paperclip aria-hidden className="size-4.5 flex-none" />}
          disabled={add.pending}
          onPick={pick}
          hint={`Hasta ${maxFiles} archivos de 100 MB cada uno.`}
        >
          {add.pending ? 'Subiendo el archivo…' : 'Añadir un archivo'}
        </FilePicker>
      )}
      <FieldError>{problem || add.error?.message}</FieldError>
    </div>
  );
}

const FileRow = (props: { name: string; size: number; children: React.ReactNode }) => (
  <li className="flex items-center gap-3 border-line border-b py-1 pr-2 pl-4 last:border-b-0">
    <span className="min-w-0 flex-1 font-mono text-note wrap-anywhere">{props.name}</span>
    <span className="flex-none text-muted text-note">{formatSize(props.size)}</span>
    {props.children}
  </li>
);

/** Lo que la mayoría de los retos no necesita. */
function MoreOptions({ values, change, errors, others }: SectionProps & { others: OtherChallenge[] }) {
  const { requires, maxAttempts } = values;
  const inUse = requires.length > 0 || maxAttempts !== '';
  const invalid = Object.keys(errors).some((name) => /^(requires|maxAttempts)/.test(name));
  const [open, setOpen] = useState(inUse);
  const free = others.filter((item) => !requires.includes(item.id));
  return (
    <Details
      summary="Más opciones"
      open={open || invalid}
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <div className="mt-3 flex flex-col gap-5">
        <Field
          label="Se abre al resolver"
          hint={requires.length === 0 ? 'Sin elegir ninguno, se abre desde el principio.' : undefined}
          error={Object.entries(errors).find(([name]) => name.startsWith('requires'))?.[1]}
        >
          <Select
            value=""
            disabled={free.length === 0}
            onChange={(event) => change({ requires: [...requires, event.target.value] })}
          >
            <option value="">{requires.length === 0 ? 'Elegir otro reto' : 'Añadir otro más'}</option>
            {free.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name} ({item.category})
              </option>
            ))}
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
        <Field
          label="Intentos por equipo"
          hint="Vacío: sin límite. Aun así, nadie puede enviar respuestas sin parar."
          error={errors.maxAttempts}
        >
          <Input
            type="number"
            inputMode="numeric"
            min={1}
            value={maxAttempts}
            onChange={(event) => change({ maxAttempts: event.target.value })}
            className="max-w-40"
          />
        </Field>
      </div>
    </Details>
  );
}
