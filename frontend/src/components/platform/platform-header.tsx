'use client';

import Link from 'next/link';
import { Logo } from '@/components/brand/logo';
import { ThemeToggle } from '@/components/brand/theme';
import { Button, ButtonLink } from '@/components/ui/button';
import { api } from '@/lib/api';

/** Cabecera de la portada de INNOVA VERSO, fuera de las páginas de cada organización. */
export function PlatformHeader({ userName }: { userName: string | null }) {
  const signOut = async () => {
    await api.delete('/session').catch(() => null);
    window.location.assign('/');
  };
  return (
    <header className="border-line border-b bg-bg">
      <div className="wrap flex h-16 items-center gap-2.5 sm:h-18">
        <Link href="/" className="mr-auto min-w-0 rounded-lg">
          <Logo className="h-auto w-37 max-w-full sm:w-49" />
        </Link>
        <ThemeToggle />
        {userName ? (
          <Button size="sm" onClick={signOut} title={`Cerrar la sesión de ${userName}`}>
            Salir
          </Button>
        ) : (
          <ButtonLink href="/entrar" size="sm">
            Entrar
          </ButtonLink>
        )}
      </div>
    </header>
  );
}
