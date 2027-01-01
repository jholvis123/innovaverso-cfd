import { type SubmissionResult, submissionResultLabels } from '@innovaverso/contracts';
import { Ban, Check, CheckCheck, type LucideIcon, X } from 'lucide-react';
import { cn } from '@/lib/cn';

const looks: Record<SubmissionResult, { icon: LucideIcon; className: string }> = {
  correct: { icon: CheckCheck, className: 'font-bold text-good' },
  partial: { icon: Check, className: 'text-good' },
  incorrect: { icon: X, className: 'text-muted' },
  annulled: { icon: Ban, className: 'text-muted' },
};

/** Cómo quedó una respuesta enviada. */
export function ResultMark({ result }: { result: SubmissionResult }) {
  const { icon: Icon, className } = looks[result];
  return (
    <span className={cn('inline-flex items-start gap-1.5', className)}>
      <Icon aria-hidden strokeWidth={2.6} className="mt-1 size-4 flex-none" />
      {submissionResultLabels[result]}
    </span>
  );
}
