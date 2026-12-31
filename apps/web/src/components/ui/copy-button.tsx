'use client';

import { Check, Copy } from 'lucide-react';
import { useState } from 'react';
import { Button } from './button';
import { useToast } from './toast';

/** `text` puede ser una función, para lo que solo se sabe en el navegador. */
export function CopyButton({ text, label = 'Copiar' }: { text: string | (() => string); label?: string }) {
  const [copied, setCopied] = useState(false);
  const toast = useToast();
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(typeof text === 'string' ? text : text());
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Sin HTTPS o sin permiso, el navegador no deja copiar.
      toast('El navegador no dejó copiar. Selecciona el texto y cópialo a mano.');
    }
  };
  const Icon = copied ? Check : Copy;
  return (
    <Button size="sm" onClick={copy}>
      <Icon aria-hidden className="size-4.5" />
      <span aria-live="polite">{copied ? 'Copiado' : label}</span>
    </Button>
  );
}
