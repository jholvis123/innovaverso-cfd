'use client';

import type { ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/toast';
import { ApiError, api } from '@/lib/api';
import { useSubmit } from '@/lib/use-submit';

/** Abre la página de una organización con la sesión que ya está abierta en la portada. */
export function EnterPage(props: {
  /** Dirección de la organización, por ejemplo `https://colegio.dominio`. */
  url: string;
  path?: string;
  look?: 'primary' | 'plain';
  children: ReactNode;
}) {
  const { url, path = '/', look = 'plain', children } = props;
  const toast = useToast();
  const enter = useSubmit(async () => {
    try {
      const { token } = await api.post<{ token: string }>('/session/pass');
      window.location.assign(`${url}/pase?a=${encodeURIComponent(path)}#${token}`);
    } catch (failure) {
      if (failure instanceof ApiError) toast(failure.message);
      throw failure;
    }
  });
  return (
    <Button look={look} pending={enter.pending} onClick={() => enter.run()}>
      {children}
    </Button>
  );
}
