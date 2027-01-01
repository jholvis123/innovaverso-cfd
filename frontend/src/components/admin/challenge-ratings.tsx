'use client';

import { type ChallengeRatings, formatNumber } from '@innovaverso/contracts';
import { ThumbsDown, ThumbsUp } from 'lucide-react';
import { useOrg } from '@/components/org-context';
import { Panel, PanelTitle } from '@/components/ui/panel';
import { formatShort } from '@/lib/time';

/** Lo que opinan del reto quienes lo resolvieron, con sus comentarios. */
export function RatingsPanel({ ratings }: { ratings: ChallengeRatings }) {
  const { timeZone } = useOrg();
  const { up, down, comments } = ratings;
  return (
    <Panel>
      <PanelTitle>Valoraciones</PanelTitle>
      {up + down === 0 ? (
        <p className="mt-1 text-muted">Cuando alguien lo resuelva, podrá decir si le gustó y por qué.</p>
      ) : (
        <p className="mt-2 flex flex-wrap gap-x-6 gap-y-1">
          <span className="flex items-center gap-2">
            <ThumbsUp aria-hidden className="size-4.5 text-good" />
            <span>
              <strong className="tnum font-bold">{formatNumber(up)}</strong> a favor
            </span>
          </span>
          <span className="flex items-center gap-2">
            <ThumbsDown aria-hidden className="size-4.5 text-bad" />
            <span>
              <strong className="tnum font-bold">{formatNumber(down)}</strong> en contra
            </span>
          </span>
        </p>
      )}
      {comments.length > 0 && (
        <ul className="mt-3 max-h-100 overflow-y-auto">
          {comments.map((item) => (
            <li key={`${item.who}-${item.at}`} className="border-line border-t py-3">
              <strong className="font-bold wrap-anywhere">{item.who}</strong>{' '}
              <span className="text-muted text-note">
                {item.positive ? 'a favor' : 'en contra'},{' '}
                <time dateTime={item.at}>{formatShort(item.at, timeZone)}</time>
              </span>
              <p className="whitespace-pre-line wrap-anywhere">{item.comment}</p>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
