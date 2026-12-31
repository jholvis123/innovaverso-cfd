'use client';

import {
  type AnswerResult,
  type AnswerTest,
  challengeValue,
  difficultyLabels,
  findWebTemplate,
  formatNumber,
  formatSize,
  plural,
  type WebCopy,
} from '@innovaverso/contracts';
import { ExternalLink } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { TilePreview } from '@/components/challenges/challenge-tile';
import { celebrate } from '@/components/effects/celebrate';
import { useOrg, useOrgPath } from '@/components/org-context';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { Markdown } from '@/components/ui/markdown';
import { Notice } from '@/components/ui/notice';
import { PanelTitle } from '@/components/ui/panel';
import { api } from '@/lib/api';
import { toNumber } from '@/lib/number';
import { useSubmit } from '@/lib/use-submit';
import { type ChallengeValues, toInput } from './challenge-values';

/** El reto como lo verán los participantes, y una forma de probar la respuesta antes de publicarlo. */
export function ChallengePreview(props: {
  values: ChallengeValues;
  files: { name: string; size: number }[];
  solves: number;
  /** El reto guardado, si su copia web se puede abrir. */
  savedId: string | undefined;
}) {
  const { values, files, solves, savedId } = props;
  const { event } = useOrg();
  const { name, category, difficulty, scoring, description, connectionInfo, template, hints } = values;
  const [points, minPoints, decay] = [values.points, values.minPoints, values.decay].map(
    (text) => toNumber(text) || 0,
  ) as [number, number, number];
  const title = name.trim() || 'Nombre del reto';
  return (
    <section
      aria-label="Vista previa"
      className="flex min-w-0 flex-col gap-5 rounded-[18px] border border-line bg-panel p-5 sm:p-6.5 xl:sticky xl:top-8"
    >
      <PanelTitle>Así lo verán</PanelTitle>
      <TilePreview
        unit={event.mode}
        challenge={{
          name: title,
          points: challengeValue({ scoring, points, minPoints, decay }, solves),
          difficulty,
          solveCount: solves,
          solved: false,
          locked: false,
        }}
      />
      <div className="border-line border-t pt-5">
        <div className="text-muted">
          {category.trim() || 'Categoría'}, dificultad {difficultyLabels[difficulty].toLowerCase()}
        </div>
        <Markdown className="mt-1.5">{description || 'Aquí va el enunciado.'}</Markdown>
        {connectionInfo && !template && (
          <Markdown className="mt-3 font-mono text-note">{connectionInfo}</Markdown>
        )}
        {files.map((file) => (
          <p key={file.name} className="mt-3 font-mono text-note wrap-anywhere">
            {file.name} <span className="font-sans text-muted">{formatSize(file.size)}</span>
          </p>
        ))}
        {hints.map((hint, index) => (
          <p key={hint.key} className="mt-3">
            <strong className="font-bold">{hints.length === 1 ? 'Pista.' : `Pista ${index + 1}.`}</strong>{' '}
            {toNumber(hint.cost) > 0
              ? `Cuesta ${plural(toNumber(hint.cost), 'punto', 'puntos')}.`
              : 'Gratis.'}
          </p>
        ))}
        {values.maxAttempts.trim() && (
          <p className="mt-3 text-muted">
            Quedan {formatNumber(toNumber(values.maxAttempts) || 0)} intentos.
          </p>
        )}
      </div>
      <div className="border-line border-t pt-5">
        {template ? <TestSite values={values} savedId={savedId} /> : <TestRules values={values} />}
      </div>
    </section>
  );
}

/** Prueba las respuestas del formulario, aunque todavía no estén guardadas. */
function TestRules({ values }: { values: ChallengeValues }) {
  const path = useOrgPath();
  const { answers } = toInput(values, 'draft');
  return (
    <TestForm
      key={JSON.stringify(answers)}
      label="Prueba la respuesta como un participante"
      onTest={async (answer) =>
        answers.length === 0
          ? { correct: false, message: 'Primero escribe la respuesta correcta en el formulario.' }
          : api.post<AnswerTest>(`${path}/admin/challenges/test`, { answers, answer })
      }
    />
  );
}

/** Abre una copia de prueba del sitio guardado y comprueba su respuesta. */
function TestSite({ values, savedId }: { values: ChallengeValues; savedId: string | undefined }) {
  const path = useOrgPath();
  const [url, setUrl] = useState('');
  const open = useSubmit(async () => {
    const copy = await api.post<WebCopy>(`${path}/challenges/${savedId}/copy`);
    setUrl(copy.url);
    window.open(copy.url, '_blank', 'noreferrer');
  });
  const { solution } = findWebTemplate(values.template!);
  return (
    <div className="flex flex-col gap-4">
      <details>
        <summary className="min-h-11 content-center font-semibold underline decoration-field underline-offset-[5px]">
          Cómo se resuelve
        </summary>
        <ol className="mt-1 flex list-decimal flex-col gap-2 pl-5">
          {solution.map((step) => (
            <li key={step}>
              <Markdown>{step}</Markdown>
            </li>
          ))}
        </ol>
      </details>
      {savedId ? (
        <>
          <div>
            <Button size="sm" onClick={open.run} pending={open.pending}>
              <ExternalLink aria-hidden className="size-4.5" />
              Abrir una copia de prueba
            </Button>
            {url && (
              <a
                href={url}
                target="_blank"
                rel="noreferrer"
                className="mt-2 block font-mono text-note wrap-anywhere"
              >
                {url}
              </a>
            )}
            {open.error && (
              <Notice tone="bad" className="mt-3">
                {open.error.message}
              </Notice>
            )}
          </div>
          <TestForm
            label="Prueba la respuesta que encontraste"
            onTest={async (answer) => {
              const { result, message } = await api.post<AnswerResult>(
                `${path}/challenges/${savedId}/answer`,
                {
                  answer,
                },
              );
              return { correct: result === 'test_correct', message };
            }}
          />
        </>
      ) : (
        <p className="text-muted">
          Cada equipo recibe una respuesta distinta, así que no hace falta escribirla. Guarda el reto para
          abrir una copia y probarlo.
        </p>
      )}
    </div>
  );
}

function TestForm({ label, onTest }: { label: string; onTest: (answer: string) => Promise<AnswerTest> }) {
  const [answer, setAnswer] = useState('');
  const [result, setResult] = useState<AnswerTest | null>(null);
  const test = useSubmit(async () => {
    setResult(null);
    const feedback = await onTest(answer);
    setResult(feedback);
    if (feedback.correct) celebrate();
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    test.run();
  };
  return (
    <form onSubmit={submit} noValidate>
      <Field label={label} error={test.error?.fields.answer}>
        <span className="flex flex-wrap gap-2.5">
          <Input
            value={answer}
            onChange={(event) => {
              setAnswer(event.target.value);
              setResult(null);
            }}
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            className="flex-1 basis-45 font-mono"
          />
          <Button type="submit" pending={test.pending}>
            Probar
          </Button>
        </span>
      </Field>
      {test.error && !test.error.fields.answer && (
        <Notice tone="bad" className="mt-3">
          {test.error.message}
        </Notice>
      )}
      {result && (
        <Notice tone={result.correct ? 'good' : 'bad'} className="mt-3">
          {result.message}
        </Notice>
      )}
    </form>
  );
}
