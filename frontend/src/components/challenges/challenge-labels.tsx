import { cn } from '@/lib/cn';

/** Cómo se llama una pista: su título, su número o solo «Pista». */
export const hintTitle = (title: string, index: number, total: number): string => {
  const name = total === 1 ? 'Pista' : `Pista ${index + 1}`;
  return title.trim() ? `${name}: ${title.trim()}.` : `${name}.`;
};

/** Etiquetas y autoría de un reto, al pie de su enunciado. */
export function ChallengeLabels(props: { tags: string[]; credit: string; className?: string }) {
  const { tags, credit, className } = props;
  if (tags.length === 0 && !credit) return null;
  return (
    <div className={cn('flex flex-wrap items-center gap-x-4 gap-y-2 text-muted text-note', className)}>
      {tags.length > 0 && (
        <ul aria-label="Etiquetas" className="flex flex-wrap gap-1.5">
          {tags.map((tag) => (
            <li key={tag} className="rounded-full bg-soft px-3 py-0.5 text-ink wrap-anywhere">
              {tag}
            </li>
          ))}
        </ul>
      )}
      {credit && <span className="wrap-anywhere">Autoría: {credit}</span>}
    </div>
  );
}
