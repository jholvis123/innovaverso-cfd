import { plural, type ReportGroup } from '@innovaverso/contracts';

/** Porcentaje logrado en cada grupo de retos, del que mejor dominan al que más les cuesta. */
export const ShareList = ({ groups }: { groups: ReportGroup[] }) => (
  <ul className="mt-4 flex flex-col gap-3.5">
    {[...groups]
      .sort((a, b) => b.solvedShare - a.solvedShare)
      .map((group) => (
        <li key={group.name}>
          <div className="flex items-baseline justify-between gap-3">
            <span className="min-w-0 font-semibold wrap-anywhere">
              {group.name}{' '}
              <span className="font-normal text-muted text-note">
                {plural(group.challenges, 'reto', 'retos')}
              </span>
            </span>
            <span className="tnum font-bold">{group.solvedShare} %</span>
          </div>
          <span aria-hidden className="mt-1.5 block h-2.5 rounded-full bg-soft">
            <span
              className="block h-full rounded-full bg-accent"
              style={{ width: `${group.solvedShare}%` }}
            />
          </span>
        </li>
      ))}
  </ul>
);
