import type { ChallengeCard } from '@innovaverso/contracts';
import { Orbit } from 'lucide-react';

export function ChallengeProgress({ challenges }: { challenges: ChallengeCard[] }) {
  const solved = challenges.filter((item) => item.solved).length;
  const percent = Math.round((100 * solved) / challenges.length);
  return (
    <div className="mt-5 flex flex-wrap items-center gap-3 text-sm font-bold">
      <Orbit aria-hidden className="size-5 text-accent" />
      <span>
        Avance: {solved} / {challenges.length}
      </span>
      <div aria-hidden className="h-2 min-w-16 flex-1 overflow-hidden rounded-full bg-line">
        <div
          className="progress-fill h-full origin-left bg-fill"
          style={{ transform: `scaleX(${solved / challenges.length})` }}
        />
      </div>
      <span className="tnum">{percent} %</span>
    </div>
  );
}
