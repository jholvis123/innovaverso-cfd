'use client';

import { useEffect, useRef, useState } from 'react';
import { ButtonLink } from '@/components/ui/button';
import { ApiError, api } from '@/lib/api';

/** Continúa en la dirección de la organización la sesión que se abrió en la portada. */
export function ClaimPass({ next }: { next: string }) {
  const [error, setError] = useState('');
  const claimed = useRef(false);
  useEffect(() => {
    // El pase sirve una sola vez, y en desarrollo React ejecuta este efecto dos veces.
    if (claimed.current) return;
    claimed.current = true;
    const token = window.location.hash.slice(1);
    window.history.replaceState(null, '', window.location.pathname);
    api
      .post('/session/claim', { token })
      .then(() => window.location.replace(next))
      .catch((failure) =>
        setError(failure instanceof ApiError ? failure.message : 'No se pudo abrir la página.'),
      );
  }, [next]);
  return (
    <main id="contenido" className="grid min-h-dvh place-items-center p-6 text-center">
      {error ? (
        <div>
          <p>{error}</p>
          <ButtonLink href="/entrar" look="primary" className="mt-5">
            Entrar con mi cuenta
          </ButtonLink>
        </div>
      ) : (
        <p role="status">Abriendo tu página…</p>
      )}
    </main>
  );
}
