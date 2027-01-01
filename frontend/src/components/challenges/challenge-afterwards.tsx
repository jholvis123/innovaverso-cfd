'use client';

import {
  type ChallengeDetail,
  formatNumber,
  formErrors,
  isStaff,
  type RatingInput,
  ratingSchema,
} from '@innovaverso/contracts';
import { ThumbsDown, ThumbsUp } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { useOrg, useOrgPath } from '@/components/org-context';
import { Button } from '@/components/ui/button';
import { Details } from '@/components/ui/details';
import { Field, Textarea } from '@/components/ui/field';
import { Markdown } from '@/components/ui/markdown';
import { Notice } from '@/components/ui/notice';
import { api } from '@/lib/api';
import { useSubmit } from '@/lib/use-submit';
import { Row } from './row';

/** Lo que viene después de responder: el reto siguiente, la solución y las opiniones. */
export function Afterwards({ detail, onGo }: { detail: ChallengeDetail; onGo: (id: string) => void }) {
  const { event, viewer } = useOrg();
  const { solved, next, solution, rating, ratings } = detail;
  const staff = isStaff(viewer?.role);
  const canRate = event.ratings !== 'off' && solved && !staff && !!viewer?.team;
  const hasCounts = ratings !== null && ratings.up + ratings.down > 0;
  if (!next && !solution && !canRate && !hasCounts) return null;
  return (
    <div className="mt-5">
      {next && (solved || staff) && (
        <Row>
          <span className="min-w-0 flex-1 basis-60 wrap-anywhere">
            <strong className="font-bold">Para seguir:</strong> {next.name}
          </span>
          <Button size="sm" look={solved ? 'primary' : 'plain'} onClick={() => onGo(next.id)}>
            Ir al siguiente reto
          </Button>
        </Row>
      )}
      {solution && (
        <Details summary="Ver la solución" className="border-line border-t py-2">
          <Markdown className="pb-3">{solution}</Markdown>
        </Details>
      )}
      {canRate && <Rating challengeId={detail.id} initial={rating} />}
      {hasCounts && (
        <Row>
          <span className="text-muted">
            A {formatNumber(ratings.up)} {ratings.up === 1 ? 'persona le' : 'personas les'} gustó este reto
            {ratings.down > 0 && ` y a ${formatNumber(ratings.down)} no`}.
          </span>
        </Row>
      )}
    </div>
  );
}

/** La opinión se guarda al tocar un pulgar; el comentario se añade después, si se quiere. */
function Rating(props: { challengeId: string; initial: ChallengeDetail['rating'] }) {
  const path = `${useOrgPath()}/challenges/${props.challengeId}/rating`;
  const [saved, setSaved] = useState(props.initial);
  const [comment, setComment] = useState(props.initial?.comment ?? '');
  const [error, setError] = useState<string>();
  const save = useSubmit(async (input: RatingInput) => {
    await api.put(path, input);
    setSaved(ratingSchema.parse(input));
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!saved) return;
    const input = { positive: saved.positive, comment };
    const found = formErrors(ratingSchema, input).comment;
    setError(found);
    if (!found) save.run(input);
  };
  const choose = (positive: boolean) => save.run({ positive, comment: saved?.comment ?? '' });
  return (
    <div className="border-line border-t py-3.5">
      {/* biome-ignore lint/a11y/useSemanticElements: un fieldset añadiría una leyenda que ya da el contexto */}
      <div role="group" aria-label="¿Te gustó este reto?" className="flex flex-wrap items-center gap-2.5">
        <span className="mr-1.5 font-bold">¿Te gustó este reto?</span>
        {[
          { positive: true, label: 'Sí', Icon: ThumbsUp },
          { positive: false, label: 'No', Icon: ThumbsDown },
        ].map(({ positive, label, Icon }) => (
          <Button
            key={label}
            size="sm"
            aria-pressed={saved?.positive === positive}
            disabled={save.pending}
            onClick={() => choose(positive)}
            className="aria-pressed:border-accent aria-pressed:bg-soft"
          >
            <Icon aria-hidden className="size-4.5" />
            {label}
          </Button>
        ))}
        {saved && (
          <span role="status" className="text-muted">
            Gracias por tu opinión.
          </span>
        )}
      </div>
      {saved && (
        <form onSubmit={submit} noValidate className="mt-3 flex flex-col items-start gap-2.5">
          <Field
            small
            className="w-full"
            label="¿Por qué? (opcional)"
            hint="Solo lo lee la organización, con tu nombre."
            error={error ?? save.error?.fields.comment}
          >
            <Textarea
              rows={2}
              value={comment}
              onChange={(event) => {
                setComment(event.target.value);
                setError(undefined);
              }}
            />
          </Field>
          <Button type="submit" size="sm" disabled={save.pending || comment.trim() === saved.comment}>
            Guardar comentario
          </Button>
        </form>
      )}
      {save.error && !save.error.fields.comment && (
        <Notice tone="bad" className="mt-3">
          {save.error.message}
        </Notice>
      )}
    </div>
  );
}
