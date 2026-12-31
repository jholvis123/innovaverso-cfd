'use client';

import { useRouter } from 'next/navigation';
import { startTransition } from 'react';
import { Button } from '@/components/ui/button';

/** Algo falló al preparar una página; lo demás sigue funcionando. */
export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  const router = useRouter();
  const retry = () =>
    startTransition(() => {
      router.refresh();
      reset();
    });
  return (
    <main id="contenido" className="wrap py-16">
      <h1 className="display text-[34px] leading-[1.1]">La página no respondió</h1>
      <p className="mt-3 text-lg text-muted">No perdiste nada. Vuelve a intentarlo en un momento.</p>
      <Button look="primary" className="mt-6" onClick={retry}>
        Volver a intentar
      </Button>
    </main>
  );
}
