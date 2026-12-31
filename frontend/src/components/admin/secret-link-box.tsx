'use client';

import type { SecretLink } from '@innovaverso/contracts';
import type { ReactNode } from 'react';
import { useOrg } from '@/components/org-context';
import { CopyButton } from '@/components/ui/copy-button';
import { Field, Input } from '@/components/ui/field';
import { formatMoment } from '@/lib/time';

/** Enlace que solo se ve una vez: la plataforma no guarda una copia que se pueda leer. */
export function SecretLinkBox({ link, children }: { link: SecretLink; children: ReactNode }) {
  const { timeZone } = useOrg();
  return (
    <div role="status" className="rounded-[14px] border border-accent bg-soft p-4.5">
      <Field
        label={children}
        hint={`Cópialo ahora: por seguridad, no se vuelve a mostrar. Vale hasta el ${formatMoment(link.expiresAt, timeZone)}.`}
      >
        <span className="flex flex-wrap gap-2.5">
          <Input
            readOnly
            value={link.url}
            onFocus={(event) => event.target.select()}
            className="h-11 flex-1 basis-55 font-mono text-note"
          />
          <CopyButton text={link.url} label="Copiar enlace" />
        </span>
      </Field>
    </div>
  );
}
