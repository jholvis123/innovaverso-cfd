import {
  type ChallengeCard,
  type Difficulty,
  difficultyLabels,
  type EventMode,
  formatNumber,
  plural,
} from '@innovaverso/contracts';
import { Check, Lock } from 'lucide-react';
import { cn } from '@/lib/cn';

const levels: Record<Difficulty, number> = { easy: 1, medium: 2, hard: 3 };

/** Tres puntos, tantos llenos como dificultad. */
export function DifficultyDots({ difficulty }: { difficulty: Difficulty }) {
  return (
    <span className="flex items-center gap-2.5">
      <svg aria-hidden width="34" height="10" viewBox="0 0 34 10" stroke="currentColor" strokeWidth="1.5">
        {[5, 17, 29].map((x, index) => (
          <circle key={x} cx={x} cy="5" r="3.6" fill={index < levels[difficulty] ? 'currentColor' : 'none'} />
        ))}
      </svg>
      {difficultyLabels[difficulty]}
    </span>
  );
}

/** Cuántos equipos o personas lo resolvieron. */
export const solversText = (count: number, unit: EventMode): string =>
  count === 0
    ? 'Nadie todavía'
    : unit === 'teams'
      ? plural(count, 'equipo', 'equipos')
      : plural(count, 'persona', 'personas');

type TileData = Pick<ChallengeCard, 'name' | 'points' | 'difficulty' | 'solveCount' | 'solved' | 'locked'>;

const tile =
  'flex min-h-33.5 w-full flex-col justify-between gap-6 rounded-[18px] border border-line bg-card px-5 py-4.5 text-left';

export function TileContent({ challenge, unit }: { challenge: TileData; unit: EventMode }) {
  const { name, points, difficulty, solveCount, solved, locked } = challenge;
  return (
    <>
      <span className="flex w-full items-start justify-between gap-3.5 font-display tracking-[-.03em]">
        <span className="min-w-0 font-semibold text-xl leading-[1.22] wrap-anywhere">{name}</span>
        <span className="tnum font-bold text-[27px] leading-none">
          {formatNumber(points)}
          <span className="sr-only"> puntos</span>
        </span>
      </span>
      <span className="flex w-full items-center justify-between gap-2.5 text-muted text-note">
        <DifficultyDots difficulty={difficulty} />
        {solved ? (
          <span className="flex items-center gap-1.5 font-bold text-good">
            <Check aria-hidden strokeWidth={3} className="size-4.5" />
            Resuelto
          </span>
        ) : locked ? (
          <span className="flex items-center gap-1.5 font-semibold text-ink">
            <Lock aria-hidden className="size-4" />
            Bloqueado
          </span>
        ) : (
          <span>{solversText(solveCount, unit)}</span>
        )}
      </span>
    </>
  );
}

export function ChallengeTile(props: { challenge: ChallengeCard; unit: EventMode; onOpen: () => void }) {
  const { challenge, unit, onOpen } = props;
  return (
    <button
      type="button"
      onClick={onOpen}
      className={cn(
        tile,
        'hover:border-accent',
        challenge.solved && 'bg-soft',
        challenge.locked && 'border-muted border-dashed bg-transparent',
      )}
    >
      <TileContent challenge={challenge} unit={unit} />
    </button>
  );
}

/** La misma tarjeta sin acción, para la vista previa de quien crea el reto. */
export function TilePreview({ challenge, unit }: { challenge: TileData; unit: EventMode }) {
  return (
    <div className={cn(tile, 'max-w-75')}>
      <TileContent challenge={challenge} unit={unit} />
    </div>
  );
}
