'use client';

import { useOrg } from '@/components/org-context';
import { Figures } from '@/components/ui/panel';
import { eventCountdown } from '@/lib/time';
import { useNow } from '@/lib/use-now';

/** Cifra con lo que falta para que el evento empiece o termine. */
export function useCountdown(): { label: string; value: string } {
  const { event, now } = useOrg();
  return eventCountdown(event, useNow(now));
}

export function CountdownFigure() {
  const { label, value } = useCountdown();
  return <Figures items={[{ label, value }]} className="w-max grid-cols-1" />;
}
