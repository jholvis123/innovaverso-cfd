'use client';

import {
  type AnswerTest,
  type AnswerTestInput,
  challengeValue,
  difficultyLabels,
  findWebTemplate,
  formatNumber,
  formatSize,
  opensCopy,
  plural,
  type WebCopy,
  type WebTemplateId,
} from '@innovaverso/contracts';
import { ExternalLink } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { ChallengeLabels, hintTitle } from '@/components/challenges/challenge-labels';
import { TilePreview } from '@/components/challenges/challenge-tile';
import { celebrate } from '@/components/effects/celebrate';
import { useOrg, useOrgPath } from '@/components/org-context';
import { Button } from '@/components/ui/button';
import { Details } from '@/components/ui/details';
import { Field, Input } from '@/components/ui/field';
import { Markdown } from '@/components/ui/markdown';
import { Notice } from '@/components/ui/notice';
import { PanelTitle } from '@/components/ui/panel';
import { api } from '@/lib/api';
import { toNumber } from '@/lib/number';
import { useSubmit } from '@/lib/use-submit';
import { answerInCopy, type ChallengeValues, toInput, wordsOf } from './challenge-values';

/** El reto como lo verán los participantes, y una forma de probar la respuesta antes de publicarlo. */
export function ChallengePreview(props: {
  values: ChallengeValues;
  files: { name: string; size: number }[];
  solves: number;
}) {
  const { values, files, solves } = props;
  const { event } = useOrg();
  const { name, category, difficulty, scoring, description, kind, connectionInfo, hints } = values;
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
        {kind === 'server' && connectionInfo && (
          <Markdown className="mt-3 font-mono text-note">{connectionInfo}</Markdown>
        )}
        {opensCopy(kind) && (
          <p className="mt-3">
            <strong className="font-bold">Sitio del reto.</strong> Cada equipo abre aquí su propia copia.
          </p>
        )}
        {files.map((file) => (
          <p key={file.name} className="mt-3 font-mono text-note wrap-anywhere">
            {file.name} <span className="font-sans text-muted">{formatSize(file.size)}</span>
          </p>
        ))}
        {hints.map((hint, index) => (
          <div key={hint.key} className="mt-3">
            <strong className="font-bold">{hintTitle(hint.title, index, hints.length)}</strong>{' '}
            {toNumber(hint.cost) > 0
              ? `Cuesta ${plural(toNumber(hint.cost), 'punto', 'puntos')}.`
              : 'Gratis.'}
            {hint.content.trim() && (
              <Details summary="Ver qué dice" className="text-note">
                <Markdown>{hint.content}</Markdown>
              </Details>
            )}
          </div>
        ))}
        {values.maxAttempts.trim() && (
          <p className="mt-3 text-muted">
            Quedan {formatNumber(toNumber(values.maxAttempts) || 0)} intentos.
          </p>
        )}
        <ChallengeLabels tags={wordsOf(values.tags)} credit={values.credit.trim()} className="mt-4" />
      </div>
      <div className="flex flex-col gap-4 border-line border-t pt-5">
        <TestChallenge values={values} />
      </div>
    </section>
  );
}

/** Prueba lo que hay en el formulario, aunque todavía no esté guardado. */
function TestChallenge({ values }: { values: ChallengeValues }) {
  const path = useOrgPath();
  const { timeZone } = useOrg();
  const { kind, site, template } = values;
  if (kind === 'site' && !site)
    return <p className="text-muted">Cuando subas tu página, aquí podrás abrir una copia y probarla.</p>;
  const { answers } = toInput(values, 'draft', timeZone);
  const inCopy = answerInCopy(values);
  return (
    <>
      {kind === 'template' && <Solution template={template} />}
      {opensCopy(kind) && <TestCopy values={values} />}
      <TestForm
        key={JSON.stringify([kind, answers])}
        label={inCopy ? 'Prueba la respuesta que encontraste' : 'Prueba la respuesta como un participante'}
        onTest={async (answer) =>
          !inCopy && answers.length === 0
            ? { correct: false, message: 'Primero escribe la respuesta correcta en el formulario.' }
            : api.post<AnswerTest>(`${path}/admin/challenges/test`, {
                answers,
                answer,
                inCopy,
              } satisfies AnswerTestInput)
        }
      />
    </>
  );
}

const Solution = ({ template }: { template: WebTemplateId }) => (
  <Details summary="Cómo se resuelve">
    <ol className="mt-1 flex list-decimal flex-col gap-2 pl-5">
      {findWebTemplate(template).solution.map((step) => (
        <li key={step}>
          <Markdown>{step}</Markdown>
        </li>
      ))}
    </ol>
  </Details>
);

function TestCopy({ values }: { values: ChallengeValues }) {
  const path = useOrgPath();
  const { timeZone } = useOrg();
  const [url, setUrl] = useState('');
  const open = useSubmit(async () => {
    const { kind, siteId, template, templateConfig } = toInput(values, 'draft', timeZone);
    const content = { kind, siteId, template, templateConfig };
    const copy = await api.post<WebCopy>(`${path}/admin/challenges/test/copy`, content);
    setUrl(copy.url);
    window.open(copy.url, '_blank', 'noreferrer');
  });
  return (
    <div>
      <Button size="sm" onClick={open.run} pending={open.pending}>
        <ExternalLink aria-hidden className="size-4.5" />
        Abrir una copia de prueba
      </Button>
      <p className="mt-1.5 text-muted text-note">
        Se abre como está ahora en el formulario, y cada vez empieza de nuevo.
      </p>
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
          {Object.values(open.error.fields)[0] ?? open.error.message}
        </Notice>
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
