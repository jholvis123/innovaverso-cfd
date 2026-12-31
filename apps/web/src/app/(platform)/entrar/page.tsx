import type { SessionInfo } from '@innovaverso/contracts';
import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { SignInForm } from '@/components/account/sign-in-form';
import { FormPage } from '@/components/site/form-page';
import { fetchApi } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Entrar' };

export default async function PlatformSignInPage() {
  const { user } = await fetchApi<SessionInfo>('/session');
  if (user) redirect('/');
  return (
    <FormPage
      title="Entrar"
      intro="Para ver y administrar tus páginas de retos."
      below={
        <p className="text-muted">
          ¿Todavía no tienes una página?{' '}
          <Link href="/crear" className="font-semibold text-ink underline underline-offset-4">
            Créala ahora
          </Link>
          . Si participas en un evento, entra desde la dirección que te dio la organización.
        </p>
      }
    >
      <SignInForm path="/session" returnTo="/" identifierLabel="Correo" />
    </FormPage>
  );
}
