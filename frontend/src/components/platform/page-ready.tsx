'use client';

import type { AdminEvent } from '@innovaverso/contracts';
import { useEffect, useRef, useState } from 'react';
import { CopyButton } from '@/components/ui/copy-button';
import { Notice } from '@/components/ui/notice';
import { api } from '@/lib/api';
import { formatCode } from '@/lib/format';
import { EnterPage } from './enter-page';

/** Último paso: la página ya existe. */
export function PageReady(props: {
  name: string;
  eventName: string;
  needsCode: boolean;
  slug: string;
  url: string;
  logoError: string;
}) {
  const { name, eventName, needsCode, slug, url, logoError } = props;
  const [code, setCode] = useState('');
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => box.current?.focus(), []);
  useEffect(() => {
    if (!needsCode) return;
    api
      .get<AdminEvent>(`/o/${slug}/admin/event`)
      .then((event) => setCode(formatCode(event.joinCode)))
      .catch(() => null);
  }, [needsCode, slug]);
  const link = needsCode && code ? `${url}/registro#${code}` : url;
  return (
    <div
      ref={box}
      tabIndex={-1}
      className="mt-7 flex flex-col gap-5 rounded-[18px] border border-line bg-panel p-5 sm:p-6.5"
    >
      <div>
        <h2 className="display text-[28px] text-good leading-[1.15]">Tu página está lista</h2>
        <p className="mt-1.5">
          {name} ya tiene su página para «{eventName}» en <strong className="wrap-anywhere">{url}</strong>
        </p>
      </div>
      {logoError && (
        <Notice tone="bad">
          El logotipo no se pudo subir: {logoError} Puedes intentarlo otra vez en Administrar, en Marca.
        </Notice>
      )}
      {code && (
        <div>
          <h3 className="font-bold">Código para participar</h3>
          <div className="mt-2 flex flex-wrap items-center gap-2.5">
            <code className="rounded-[10px] bg-soft px-4 py-2 font-mono text-xl tracking-wider">{code}</code>
            <CopyButton text={link} label="Copiar enlace con el código" />
          </div>
          <p className="mt-1.5 text-muted text-note">Compártelo cuando quieras abrir la inscripción.</p>
        </div>
      )}
      <div className="flex flex-wrap gap-2.5">
        <EnterPage url={url} look="primary">
          Abrir la página
        </EnterPage>
        <EnterPage url={url} path="/admin">
          Administrarla
        </EnterPage>
      </div>
    </div>
  );
}
