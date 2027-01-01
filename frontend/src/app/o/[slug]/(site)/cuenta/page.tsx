import type { MyAccount } from '@innovaverso/contracts';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { ChangeEmail } from '@/components/account/change-email';
import { ChangePassword } from '@/components/account/change-password';
import { MyDetails } from '@/components/account/my-details';
import { PageHeading } from '@/components/site/page-heading';
import { Panel, PanelTitle } from '@/components/ui/panel';
import { fetchApi, getOrg } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Mi cuenta' };

export default async function AccountPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug, viewer, name } = await getOrg((await params).slug);
  if (!viewer) redirect('/entrar?volver=/cuenta');
  const account = viewer.role ? await fetchApi<MyAccount>(`/o/${slug}/me`) : null;
  // Un usuario no lleva arroba; quien entra con correo lo puede cambiar.
  const withEmail = viewer.login.includes('@');
  return (
    <>
      <PageHeading title="Mi cuenta" />
      <div className="wrap grid items-start gap-6 lg:grid-cols-2">
        <Panel>
          <PanelTitle>Tus datos</PanelTitle>
          {account ? (
            <MyDetails key={JSON.stringify(account)} account={account} />
          ) : (
            <p className="mt-3">
              Entras con <strong className="font-semibold wrap-anywhere">{viewer.login}</strong>. Todavía no
              participas en {name}.
            </p>
          )}
        </Panel>
        <div className="flex min-w-0 flex-col gap-6">
          <Panel>
            <PanelTitle>Cambiar la contraseña</PanelTitle>
            <ChangePassword />
          </Panel>
          {withEmail && (
            <Panel>
              <PanelTitle>Cambiar el correo</PanelTitle>
              <ChangeEmail />
            </Panel>
          )}
        </div>
      </div>
    </>
  );
}
