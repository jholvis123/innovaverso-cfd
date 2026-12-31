import { headers } from 'next/headers';
import { Logo } from '@/components/brand/logo';
import { Sky } from '@/components/brand/sky';
import { ButtonAnchor, ButtonLink } from '@/components/ui/button';
import { currentOrg, platformUrl } from '@/lib/org';

export default async function NotFoundPage() {
  const slug = (await headers()).get('x-org-slug');
  const org = await currentOrg();
  const free = slug && !org;
  return (
    <main id="contenido" className="relative grid min-h-dvh place-items-center overflow-hidden p-6">
      <Sky aside />
      <div className="relative max-w-[560px]">
        {!org && <Logo className="mb-8 w-49" />}
        <h1 className="display text-[34px] leading-[1.1] sm:text-[44px]">
          {free ? 'Aquí todavía no hay una página' : 'No encontramos esta página'}
        </h1>
        <p className="mt-3 text-lg text-muted">
          {free
            ? 'Revisa que la dirección esté bien escrita. Si buscas crear una página de retos, puedes hacerlo ahora.'
            : 'Puede que la dirección esté mal escrita o que ya no tengas acceso.'}
        </p>
        <div className="mt-6">
          {free ? (
            <ButtonAnchor href={`${platformUrl}/crear`} look="primary">
              Crear una página
            </ButtonAnchor>
          ) : (
            <ButtonLink href="/" look="primary">
              Ir al inicio
            </ButtonLink>
          )}
        </div>
      </div>
    </main>
  );
}
