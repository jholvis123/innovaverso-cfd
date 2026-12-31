'use client';

import { CopyButton } from '@/components/ui/copy-button';

/** Copia el enlace de inscripción, que ya lleva el código escrito. */
export function CopyInvite({ code }: { code: string }) {
  return (
    <CopyButton
      label="Copiar enlace con el código"
      text={() => `${window.location.origin}/registro#${code}`}
    />
  );
}
