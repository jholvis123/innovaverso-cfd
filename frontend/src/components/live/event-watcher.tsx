'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef } from 'react';
import { playCue } from '@/components/effects/sound';
import { useOrg } from '@/components/org-context';
import { useToast } from '@/components/ui/toast';
import { useServerOffset } from '@/lib/use-now';
import { useLive } from './live-provider';

const maxTimer = 2 ** 31 - 1;

/** Vuelve a dibujar la página cuando el evento cambia, empieza, se congela o termina, y muestra los avisos. */
export function EventWatcher() {
  const router = useRouter();
  const toast = useToast();
  const { event, viewer } = useOrg();
  const offset = useServerOffset();
  const redraw = useRef<ReturnType<typeof setTimeout>>(undefined);

  useLive(
    (message) => {
      if (message.type === 'event') {
        clearTimeout(redraw.current);
        redraw.current = setTimeout(() => router.refresh(), Math.random() * message.within);
      }
      if (message.type === 'announcement' && viewer?.role) {
        playCue('notice');
        toast(
          <Link href="/avisos" className="underline decoration-accent underline-offset-4">
            Aviso: {message.title}
          </Link>,
          { sticky: true, icon: 'bell' },
        );
      }
      if (message.type === 'solve' && message.first) {
        if (viewer?.team?.name !== message.team) playCue('notice');
        toast(`Primer acierto de «${message.challenge}»: ${message.team}`, { icon: 'trophy' });
      }
    },
    () => router.refresh(),
  );

  useEffect(() => () => clearTimeout(redraw.current), []);

  useEffect(() => {
    const now = Date.now() + offset;
    const next = [event.startsAt, event.freezeAt, event.endsAt]
      .map((date) => (date ? Date.parse(date) : 0))
      .filter((time) => time > now)
      .sort((a, b) => a - b)[0];
    if (!next || next - now > maxTimer) return;
    // Una pausa al azar reparte las visitas: todos esperan el mismo segundo.
    const timer = setTimeout(() => router.refresh(), next - now + 300 + Math.random() * 2500);
    return () => clearTimeout(timer);
  }, [event.startsAt, event.freezeAt, event.endsAt, offset, router]);

  return null;
}
