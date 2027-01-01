import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

/** Marca corta junto a un nombre: bloqueada, sancionado, oculto… */
export const Tag = ({ children, tone = 'bad' }: { children: ReactNode; tone?: 'bad' | 'info' }) => (
  <span
    className={cn(
      'ml-2.5 inline-block rounded-full px-2.5 py-0.5 font-semibold text-sm',
      tone === 'bad' ? 'bg-bad-soft text-bad' : 'bg-soft',
    )}
  >
    {children}
  </span>
);
