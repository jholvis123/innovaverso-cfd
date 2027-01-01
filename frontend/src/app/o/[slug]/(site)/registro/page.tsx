import { isStaff, registrationDescriptions } from '@innovaverso/contracts';
import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { JoinForm } from '@/components/account/join-form';
import { FormPage } from '@/components/site/form-page';
import { ButtonLink } from '@/components/ui/button';
import { getOrg } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Inscripción' };

export default async function JoinPage({ params }: { params: Promise<{ slug: string }> }) {
  const { event, viewer, full } = await getOrg((await params).slug);
  if (viewer?.enrolled || viewer?.blocked || isStaff(viewer?.role)) redirect('/');
  const closed =
    event.phase === 'ended'
      ? `${event.name} ya terminó.`
      : event.registration === 'invite'
        ? 'Para participar necesitas un enlace de invitación. Pídelo a la organización y ábrelo en este navegador.'
        : event.registration === 'closed'
          ? 'Las inscripciones están cerradas.'
          : full &&
            `Ya no quedan lugares en ${event.name}. Si crees que te falta entrar, habla con la organización.`;
  if (closed)
    return (
      <FormPage title="Inscripción">
        <p>{closed}</p>
        <div className="mt-5 flex flex-wrap gap-2.5">
          {!viewer && (
            <ButtonLink href="/entrar" look="primary">
              Ya tengo cuenta
            </ButtonLink>
          )}
          <ButtonLink href="/">Volver al inicio</ButtonLink>
        </div>
      </FormPage>
    );
  return (
    <FormPage
      title="Inscríbete"
      intro={`En ${event.name}. ${
        event.registration === 'code' && event.emailDomains.length > 0
          ? 'Necesitas el código y un correo de la organización.'
          : registrationDescriptions[event.registration]
      }`}
      below={
        !viewer && (
          <p className="text-muted">
            ¿Ya tienes cuenta?{' '}
            <Link
              href="/entrar?volver=/registro"
              className="font-semibold text-ink underline underline-offset-4"
            >
              Entra
            </Link>
            .
          </p>
        )
      }
    >
      <JoinForm />
    </FormPage>
  );
}
