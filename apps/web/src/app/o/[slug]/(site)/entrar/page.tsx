import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { SignInForm } from '@/components/account/sign-in-form';
import { FormPage } from '@/components/site/form-page';
import { safePath } from '@/lib/navigation';
import { getOrg } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Entrar' };

export default async function SignInPage(props: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ volver?: string }>;
}) {
  const org = await getOrg((await props.params).slug);
  const returnTo = safePath((await props.searchParams).volver);
  if (org.viewer) redirect(returnTo);
  const usesUsernames = org.event.registration === 'code';
  return (
    <FormPage
      title="Entrar"
      intro={`A la página de retos de ${org.name}.`}
      below={
        <p className="text-muted">
          ¿Es tu primera vez aquí?{' '}
          <Link href="/registro" className="font-semibold text-ink underline underline-offset-4">
            Inscríbete
          </Link>
          . Si olvidaste tu contraseña, pide un enlace nuevo a la organización.
        </p>
      }
    >
      <SignInForm
        path={`/o/${org.slug}/session`}
        returnTo={returnTo}
        identifierLabel={usesUsernames ? 'Usuario o correo' : 'Correo o usuario'}
      />
    </FormPage>
  );
}
